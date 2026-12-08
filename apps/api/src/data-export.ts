// تصدير كل بيانات المنصة (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم ب). للمالك بس.
//
// الخطوات: المالك يطلب رمز تحقق جديد على جواله ← يدخله ← الخادم يجهّز ملف واحد مشفّر ← رابط تحميل مؤقت ساعة وحدة.
// - **التشفير بنفس طريقة النسخ الاحتياطي** (docs/backup.md): AES-256-CBC بمفتاح مشتق بـ PBKDF2-SHA256 (٦٠٠ ألف دورة)
//   من BACKUP_ENCRYPTION_KEY، وبنفس صيغة openssl، فينفك بنفس الأمر:
//     openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_ENCRYPTION_KEY -in الملف.tar.enc | tar -x
// - داخل الملف (tar): data.json (كل جدول بصفوفه)، وfiles/ (المستندات والصور من التخزين الخاص)، وmanifest.sha256.
// - **المفتاح ما يطلع في اللوحة أبدًا**، والخادم ما يرجّعه.
// - ما نصدّر الجلسات ورموز التحقق (بصمات مؤقتة ما لها فايدة برا المنصة). أرقام الهويات تبقى مشفّرة بـ DATA_ENCRYPTION_KEY.
// - مرة وحدة كل ٢٤ ساعة، وكل تصدير ينكتب في السجل ويوصل تنبيه للمالك نفسه.
// - الملف ينمسح من التخزين بعد ما ينتهي الرابط (المهمة الدورية purgeExpiredExports).
import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2, randomBytes, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { audit } from "./audit.ts";
import { verifyStepUp, type SessionUser } from "./auth.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";
import { notify } from "./notify.ts";
import { safeEqualHex } from "./security.ts";
import type { FileStorage } from "./storage.ts";

const pbkdf2Async = promisify(pbkdf2);
export const EXPORT_PBKDF2_ITER = 600_000;
export const EXPORT_LINK_TTL_MS = 3600_000;
export const EXPORT_COOLDOWN_MS = 24 * 3600_000;
/** جداول ما تنصدّر: بصمات مؤقتة للدخول، ما تخص البيانات. */
const SKIP_TABLES = new Set(["sessions", "otp_codes"]);

// ───────── tar بسيط (صيغة ustar)، عشان نطلع ملف يفتحه أي جهاز بدون مكتبة ─────────

function tarHeader(name: string, size: number, mtime: number): Buffer {
  const h = Buffer.alloc(512, 0);
  const put = (off: number, len: number, value: string) => h.write(value, off, len, "ascii");
  const octal = (n: number, len: number) => n.toString(8).padStart(len - 1, "0") + "\0";
  put(0, 100, name);
  put(100, 8, octal(0o600, 8));
  put(108, 8, octal(0, 8));
  put(116, 8, octal(0, 8));
  put(124, 12, octal(size, 12));
  put(136, 12, octal(mtime, 12));
  put(148, 8, "        ");
  put(156, 1, "0");
  put(257, 6, "ustar\0");
  put(263, 2, "00");
  let sum = 0;
  for (const b of h) sum += b;
  put(148, 8, sum.toString(8).padStart(6, "0") + "\0 ");
  return h;
}

export function buildTar(entries: { name: string; bytes: Buffer }[], mtime: Date): Buffer {
  const parts: Buffer[] = [];
  const secs = Math.floor(mtime.getTime() / 1000);
  for (const e of entries) {
    if (!/^[A-Za-z0-9._/-]{1,99}$/.test(e.name)) throw new Error(`اسم غير صالح في الأرشيف: ${e.name}`);
    parts.push(tarHeader(e.name, e.bytes.length, secs), e.bytes);
    const pad = (512 - (e.bytes.length % 512)) % 512;
    if (pad) parts.push(Buffer.alloc(pad, 0));
  }
  parts.push(Buffer.alloc(1024, 0));
  return Buffer.concat(parts);
}

/** يقرأ tar اللي يطلعه buildTar (للاختبار وللفك على الخادم لو احتجنا). */
export function readTar(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let off = 0;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const name = h.subarray(0, 100).toString("ascii").replace(/\0.*$/s, "");
    const size = parseInt(h.subarray(124, 136).toString("ascii").replace(/\0.*$/s, "").trim(), 8);
    out.set(name, buf.subarray(off + 512, off + 512 + size));
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

// ───────── تشفير بصيغة openssl enc -aes-256-cbc -pbkdf2 ─────────

/** نفس مخرجات: openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 (الملف يبدأ بـ «Salted__» ثم ٨ بايت ملح). */
export async function encryptOpenssl(plain: Buffer, pass: string, iter = EXPORT_PBKDF2_ITER): Promise<Buffer> {
  const salt = randomBytes(8);
  const km = await pbkdf2Async(pass, salt, iter, 48, "sha256");
  const c = createCipheriv("aes-256-cbc", km.subarray(0, 32), km.subarray(32, 48));
  return Buffer.concat([Buffer.from("Salted__", "ascii"), salt, c.update(plain), c.final()]);
}

export async function decryptOpenssl(enc: Buffer, pass: string, iter = EXPORT_PBKDF2_ITER): Promise<Buffer> {
  if (enc.subarray(0, 8).toString("ascii") !== "Salted__") throw new Error("الملف مو بصيغة openssl");
  const km = await pbkdf2Async(pass, enc.subarray(8, 16), iter, 48, "sha256");
  const d = createDecipheriv("aes-256-cbc", km.subarray(0, 32), km.subarray(32, 48));
  return Buffer.concat([d.update(enc.subarray(16)), d.final()]);
}

// ───────── جمع البيانات ─────────

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** قيم bytea وغيرها تنكتب base64 بدل مصفوفة أرقام. */
function jsonReplacer(_k: string, v: unknown) {
  if (v instanceof Uint8Array) return { base64: Buffer.from(v).toString("base64") };
  if (v && typeof v === "object" && (v as { type?: string }).type === "Buffer" && Array.isArray((v as { data?: unknown }).data))
    return { base64: Buffer.from((v as { data: number[] }).data).toString("base64") };
  return v;
}

/** يبني الأرشيف (قبل التشفير): كل الجداول، وكل الملفات المذكورة في أعمدة storage_key، والبصمات. */
export async function buildExportArchive(db: Db, storage: FileStorage, now: Date): Promise<Buffer> {
  const tables = (
    await db.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
    )
  )
    .map((r) => r.table_name)
    .filter((t) => !SKIP_TABLES.has(t));
  const data: Record<string, unknown[]> = {};
  // الأسماء من information_schema (مو من المستخدم)، ونحطها بين علامتي تنصيص.
  for (const t of tables) data[t] = await db.query(`SELECT * FROM "${t.replaceAll('"', '""')}"`);

  const keyCols = await db.query<{ table_name: string; column_name: string }>(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name LIKE '%storage_key'",
  );
  const keys = new Set<string>();
  for (const c of keyCols)
    for (const row of (data[c.table_name] ?? []) as Record<string, unknown>[]) {
      const k = row[c.column_name];
      if (typeof k === "string" && /^[A-Za-z0-9._-]{1,90}$/.test(k)) keys.add(k);
    }

  const entries: { name: string; bytes: Buffer }[] = [];
  const missing: string[] = [];
  for (const k of [...keys].sort()) {
    const bytes = await storage.get(k);
    if (bytes) entries.push({ name: `files/${k}`, bytes });
    else missing.push(k);
  }
  const json = Buffer.from(
    JSON.stringify({ exportedAt: now.toISOString(), format: 1, tables: data, missingFiles: missing, skippedTables: [...SKIP_TABLES] }, jsonReplacer),
    "utf8",
  );
  entries.unshift({ name: "data.json", bytes: json });
  const manifest = entries.map((e) => `${sha256(e.bytes)}  ${e.name}`).join("\n") + "\n";
  entries.push({ name: "manifest.sha256", bytes: Buffer.from(manifest, "utf8") });
  return buildTar(entries, now);
}

// ───────── الرابط المؤقت ─────────

function signExport(secret: string, id: string, exp: number, by: string) {
  return createHmac("sha256", secret).update(`export:${id}:${exp}:${by}`).digest("hex");
}

export function signExportLink(secret: string, id: string, by: string, expiresAt: Date) {
  const exp = Math.floor(expiresAt.getTime() / 1000);
  return `/v1/admin/owner/exports/${id}/download?exp=${exp}&by=${by}&sig=${signExport(secret, id, exp, by)}`;
}

export function verifyExportLink(secret: string, id: string, q: { exp?: string; by?: string; sig?: string }, now: Date): string | null {
  const exp = Number(q.exp);
  if (!q.by || !q.sig || !Number.isInteger(exp) || !/^[a-f0-9]{64}$/.test(q.sig)) return null;
  if (exp < Math.floor(now.getTime() / 1000)) return null;
  if (!safeEqualHex(q.sig, signExport(secret, id, exp, q.by))) return null;
  return q.by;
}

// ───────── العمليات ─────────

const riyadhTime = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " الساعة ");

export type ExportDeps = { db: Db; storage: FileStorage; authSecret: string; backupKey: string | undefined };

export async function createDataExport(deps: ExportDeps, owner: SessionUser, code: string, now: Date) {
  const { db, storage } = deps;
  if (!deps.backupKey) throw new ApiError(503, "export_not_configured");
  const [last] = await db.query<{ created_at: Date }>("SELECT created_at FROM data_exports ORDER BY created_at DESC LIMIT 1");
  if (last && now.getTime() - new Date(last.created_at).getTime() < EXPORT_COOLDOWN_MS) {
    throw new ApiError(429, "export_rate_limited", undefined, {
      retryAfterSeconds: Math.ceil((new Date(last.created_at).getTime() + EXPORT_COOLDOWN_MS - now.getTime()) / 1000),
    });
  }
  await verifyStepUp(db, deps.authSecret, owner.phone, code, now);

  const archive = await buildExportArchive(db, storage, now);
  const enc = await encryptOpenssl(archive, deps.backupKey);
  const key = randomUUID();
  await storage.put(key, enc);
  const expiresAt = new Date(now.getTime() + EXPORT_LINK_TTL_MS);
  const hash = sha256(enc);
  const [row] = await db.query<{ id: string }>(
    "INSERT INTO data_exports (requested_by, storage_key, size_bytes, sha256, created_at, expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [owner.id, key, enc.length, hash, now, expiresAt],
  );
  await audit(db, actorOf(owner), "data.export_all", { type: "data_export", id: row.id }, { sizeBytes: enc.length, sha256: hash });
  await notify(db, [owner.id], "data_exported", { title: riyadhTime(now), link: { screen: "owner_transfer" } }, now);
  return {
    id: row.id,
    sizeBytes: enc.length,
    sha256: hash,
    expiresAt: expiresAt.toISOString(),
    downloadPath: signExportLink(deps.authSecret, row.id, owner.id, expiresAt),
  };
}

/** فتح رابط التحميل: الرابط سليم، واللي طلبه لسا المالك، والملف ما انتهى. */
export async function openDataExport(deps: ExportDeps, id: string, q: { exp?: string; by?: string; sig?: string }, now: Date) {
  const by = verifyExportLink(deps.authSecret, id, q, now);
  if (!by) throw new ApiError(403, "link_invalid");
  const [owner] = await deps.db.query("SELECT 1 FROM staff WHERE user_id=$1 AND active AND role='owner'", [by]);
  if (!owner) throw new ApiError(403, "link_invalid");
  const [row] = await deps.db.query<{ storage_key: string; created_at: Date; expires_at: Date; purged_at: Date | null }>(
    "SELECT storage_key, created_at, expires_at, purged_at FROM data_exports WHERE id=$1 AND requested_by=$2",
    [id, by],
  );
  if (!row || row.purged_at || new Date(row.expires_at) <= now) throw new ApiError(410, "export_expired");
  const bytes = await deps.storage.get(row.storage_key);
  if (!bytes) throw new ApiError(410, "export_expired");
  await deps.db.query("UPDATE data_exports SET downloaded_at = COALESCE(downloaded_at, $2) WHERE id=$1", [id, now]);
  await audit(deps.db, { id: by, role: "owner" }, "data.export_downloaded", { type: "data_export", id });
  const stamp = new Date(row.created_at).toISOString().replace(/[-:]/g, "").slice(0, 15);
  return { bytes, filename: `mazood-export-${stamp}Z.tar.enc` };
}

export async function lastDataExport(db: Db) {
  const [r] = await db.query<{ id: string; created_at: Date; expires_at: Date; downloaded_at: Date | null; purged_at: Date | null; size_bytes: string }>(
    "SELECT id, created_at, expires_at, downloaded_at, purged_at, size_bytes::text FROM data_exports ORDER BY created_at DESC LIMIT 1",
  );
  return r
    ? {
        id: r.id,
        createdAt: new Date(r.created_at).toISOString(),
        expiresAt: new Date(r.expires_at).toISOString(),
        downloaded: !!r.downloaded_at,
        purged: !!r.purged_at,
        sizeBytes: Number(r.size_bytes),
      }
    : null;
}

/** المهمة الدورية: تمسح ملفات التصدير اللي انتهى رابطها. */
export async function purgeExpiredExports(db: Db, storage: FileStorage | undefined, now: Date): Promise<number> {
  if (!storage) return 0;
  const rows = await db.query<{ id: string; storage_key: string }>("SELECT id, storage_key FROM data_exports WHERE purged_at IS NULL AND expires_at <= $1", [
    now,
  ]);
  for (const r of rows) {
    await storage.remove(r.storage_key);
    await db.query("UPDATE data_exports SET purged_at=$2 WHERE id=$1", [r.id, now]);
  }
  return rows.length;
}
