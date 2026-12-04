// سجل الأخطاء (القرار ٧٣). كل خطأ ما توقعناه (في الخادم، أو المهام الدورية، أو الشاشات) ينحفظ في
// جدول error_events، ويطلع للمدير العام والمالك في لوحة الإدارة («الأخطاء»)، مجمّع حسب نوعه.
//
// الخصوصية (نظام حماية البيانات الشخصية): قبل الحفظ ننظّف النص من أرقام الجوالات، وأي رقم طويل
// (رمز الدخول، والهوية، والسجل التجاري، والحساب البنكي)، والإيميلات، والرموز السرية، والاستعلامات
// في الروابط. فالسجل فيه وش صار ووين، بدون بيانات أحد.
//
// ليه جدول عندنا وما استخدمنا خدمة خارجية (مثل Sentry)؟ نبدأ بدون تكلفة وبدون ما نطلّع بيانات برا
// المنصة. ولو احتجناها بعدين: recordError هي النقطة الوحيدة اللي تنضاف فيها.
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "./db.ts";

export type ErrorSource = "server" | "job" | "client";

/** حروف الرقم المرجعي: بدون الحروف اللي تتلخبط وقت القراءة بالجوال (O و0، I و1). */
const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** رقم مرجعي قصير لكل طلب (٨ حروف). يطلع للمستخدم مع رسالة الخطأ، ويدوّر به الموظف في اللوحة. */
export function newRequestId(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
  return out;
}

/**
 * ينظّف النص من البيانات الشخصية والسرية قبل ما ينحفظ أو ينكتب في السجل.
 * الترتيب مهم: الروابط أول (عشان استعلاماتها تنشال كاملة)، بعدها الرموز، بعدها الأرقام.
 */
export function scrub(text: string): string {
  return (
    text
      // الاستعلام في أي رابط: ممكن فيه جوال أو رمز (?phone=05...).
      .replace(/(https?:\/\/[^\s?#"')]+)\?[^\s"')]*/g, "$1?[مخفي]")
      .replace(/(\/v1\/[^\s?"')]*)\?[^\s"')]*/g, "$1?[مخفي]")
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [مخفي]")
      // رموز الجلسات والمفاتيح: سلسلة طويلة من حروف وأرقام (رموزنا ٤٣ حرف).
      .replace(/[A-Za-z0-9_-]{40,}/g, "[رمز]")
      .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[A-Za-z]{2,}/g, "[بريد]")
      // جوال سعودي بأي صيغة: 05xxxxxxxx أو 9665xxxxxxxx أو +966 5x xxx xxxx.
      .replace(/(?:\+?966|0)?\s?5\d(?:[\s-]?\d){7}/g, "[جوال]")
      // أي رقم من ٦ خانات أو أكثر: رمز الدخول، والهوية، والسجل، والحساب البنكي.
      .replace(/\d{6,}/g, "[رقم]")
  );
}

const clip = (s: string | null | undefined, max: number) => (s ? (s.length > max ? `${s.slice(0, max)}…` : s) : null);

/**
 * بصمة الخطأ: نفس المصدر ونفس النوع ونفس الرسالة (بعد ما نشيل الأرقام والمعرّفات) ونفس أول سطر
 * من مكان الكود. بدون أرقام الأسطر، عشان النشر الجديد ما يفرّق نفس الخطأ لمجموعتين.
 */
export function fingerprintOf(source: ErrorSource, name: string, message: string, stack?: string | null): string {
  const normalizedMessage = message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id")
    .replace(/\d+/g, "#")
    .slice(0, 300);
  const firstFrame = (stack ?? "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith("at ") || l.includes("@"))
    ?.replace(/:\d+(:\d+)?/g, "")
    .replace(/\?[^\s)]*/g, "");
  return createHash("sha256")
    .update(`${source}|${name}|${normalizedMessage}|${firstFrame ?? ""}`)
    .digest("hex")
    .slice(0, 16);
}

export type ErrorEventInput = {
  source: ErrorSource;
  name: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  requestId?: string | null;
  userId?: string | null;
  userRole?: string | null;
  platform?: string | null;
  appVersion?: string | null;
};

/** يحوّل أي شي انرمى (Error أو نص أو كائن) لاسم ورسالة ومكان. */
export function describeThrown(err: unknown): { name: string; message: string; stack: string | null } {
  if (err instanceof Error) return { name: err.name || "Error", message: err.message, stack: err.stack ?? null };
  if (typeof err === "string") return { name: "Error", message: err, stack: null };
  try {
    return { name: "NonError", message: JSON.stringify(err) ?? String(err), stack: null };
  } catch {
    return { name: "NonError", message: String(err), stack: null };
  }
}

/** النسخة النظيفة من الخطأ: هي اللي تنحفظ وهي اللي تنكتب في سجل الخادم. */
export function cleanError(e: { name: string; message: string; stack?: string | null }) {
  return {
    name: clip(scrub(e.name), 100) ?? "Error",
    message: clip(scrub(e.message), 500) ?? "",
    stack: clip(e.stack ? scrub(e.stack) : null, 4000),
  };
}

/**
 * يحفظ الخطأ. ما يرمي أبدًا: لو فشل الحفظ نفسه (القاعدة واقفة مثلًا) يرجّع false، والمستدعي يكتفي
 * بسجل الخادم. ما نبي خلل في التسجيل يغطّي على الخطأ الأصلي.
 */
export async function recordError(db: Db, input: ErrorEventInput, now: Date): Promise<boolean> {
  const clean = cleanError(input);
  const route = input.route ? clip(scrub(input.route.split("?")[0]), 200) : null;
  try {
    await db.query(
      `INSERT INTO error_events (fingerprint, source, name, message, stack, route, request_id, user_id, user_role, platform, app_version, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        fingerprintOf(input.source, clean.name, clean.message, clean.stack),
        input.source,
        clean.name,
        clean.message,
        clean.stack,
        route,
        input.requestId ?? null,
        input.userId ?? null,
        input.userRole ?? null,
        input.platform ?? null,
        clip(input.appVersion, 40),
        now,
      ],
    );
    return true;
  } catch {
    return false;
  }
}

export type ErrorGroup = {
  fingerprint: string;
  source: ErrorSource;
  name: string;
  message: string;
  stack: string | null;
  route: string | null;
  lastRef: string | null;
  count: number;
  users: number;
  firstSeen: string;
  lastSeen: string;
};

/**
 * الأخطاء مجمّعة حسب البصمة: كم مرة صار، وكم مستخدم تأثّر، وأول وآخر مرة، وآخر نسخة من الرسالة.
 * ref: يرجّع بس المجموعة اللي فيها هذا الرقم المرجعي (العميل يعطيه لخدمة العملاء).
 */
export async function errorGroups(db: Db, opts: { since: Date; ref?: string | null }): Promise<ErrorGroup[]> {
  const rows = await db.query<ErrorGroup & { firstSeen: Date | string; lastSeen: Date | string }>(
    `SELECT fingerprint, source, name,
            count(*)::int AS count,
            count(DISTINCT user_id)::int AS users,
            min(created_at) AS "firstSeen",
            max(created_at) AS "lastSeen",
            (array_agg(message ORDER BY created_at DESC))[1] AS message,
            (array_agg(stack ORDER BY created_at DESC))[1] AS stack,
            (array_agg(route ORDER BY created_at DESC))[1] AS route,
            (array_agg(request_id ORDER BY created_at DESC) FILTER (WHERE request_id IS NOT NULL))[1] AS "lastRef"
       FROM error_events
      WHERE created_at >= $1
        AND ($2::text IS NULL OR fingerprint IN (SELECT fingerprint FROM error_events WHERE request_id = $2))
      GROUP BY fingerprint, source, name
      ORDER BY max(created_at) DESC
      LIMIT 100`,
    [opts.since, opts.ref ?? null],
  );
  return rows.map((r) => ({ ...r, firstSeen: new Date(r.firstSeen).toISOString(), lastSeen: new Date(r.lastSeen).toISOString() }));
}

/** مدة الاحتفاظ: ٩٠ يوم تكفي نشوف هل الخطأ رجع بعد الإصلاح، وبعدها ما نحتاجه. */
export const ERROR_RETENTION_DAYS = 90;

export async function purgeOldErrors(db: Db, now: Date): Promise<number> {
  const rows = await db.query<{ id: string }>("DELETE FROM error_events WHERE created_at < $1 RETURNING id", [
    new Date(now.getTime() - ERROR_RETENTION_DAYS * 86400_000),
  ]);
  return rows.length;
}
