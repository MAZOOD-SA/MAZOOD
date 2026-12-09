// أدوات للاختبارات: تطبيق كامل على PostgreSQL داخل العملية (PGlite) وساعة نتحكم فيها.
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.ts";
import { memoryStorage, type FileStorage } from "./storage.ts";
import { loadConfig } from "./config.ts";
import { createPgliteDb, type Db } from "./db.ts";
import { migrate } from "./migrate.ts";
import { normalizeSaudiMobile, requiredDocsFor } from "@mazood/shared";
import type { SmsSender } from "./sms.ts";
import type { EmailSender } from "./email.ts";

export type TestCtx = {
  app: FastifyInstance;
  db: Db;
  /** التخزين الخاص (في الذاكرة)، عشان الاختبار يتأكد إن الملف انحذف فعلًا. */
  storage: FileStorage;
  /** الإعدادات (منها سر التوقيع)، عشان الاختبار يصنع رابط موقّع باسم مستخدم معيّن. */
  config: ReturnType<typeof loadConfig>;
  clock: { now: Date; advance(ms: number): void };
  /** آخر رمز «أُرسل» لكل رقم. */
  codes: Map<string, string>;
  signIn(phone: string, as?: "factory" | "provider"): Promise<{ token: string; userId: string }>;
  /** يضيف موظف مباشرة في القاعدة ويدخّله. */
  staff(phone: string, role: string): Promise<{ token: string; userId: string }>;
  /** مزوّد موثّق جاهز (مستنداته مقبولة مباشرة في القاعدة، بدون المرور على شاشة التوثيق). */
  verifiedProvider(phone: string, categories?: string[], extraDocs?: string[]): Promise<{ token: string; userId: string; providerId: string }>;
  /** مصنع داخل ومكمّل بياناته. */
  factory(phone: string, name?: string): Promise<{ token: string; userId: string; factoryId: string }>;
  close(): Promise<void>;
};

export async function createTestCtx(
  opts: {
    strictRateLimits?: boolean;
    /** متغيرات بيئة زيادة للإعدادات (مثل BACKUP_ENCRYPTION_KEY أو MAZOOD_ENV). */
    env?: Record<string, string>;
    email?: EmailSender;
  } = {},
): Promise<TestCtx> {
  const db = await createPgliteDb();
  await migrate(db);
  const clock = {
    now: new Date("2026-11-22T10:00:00Z"),
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms);
    },
  };
  const codes = new Map<string, string>();
  const sms: SmsSender = {
    async send(phone, text) {
      codes.set(phone, /(\d{6})/.exec(text)![1]);
    },
  };
  const config = loadConfig({ NODE_ENV: "test", ...opts.env });
  const storage = memoryStorage();
  const app = await buildApp({ db, sms, config, storage, now: () => clock.now, strictRateLimits: opts.strictRateLimits, email: opts.email });

  async function signIn(phone: string, as?: "factory" | "provider") {
    const r1 = await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone } });
    if (r1.statusCode !== 202) throw new Error(`otp request failed: ${r1.body}`);
    const normalized = normalizeSaudiMobile(phone)!;
    const r2 = await app.inject({
      method: "POST",
      url: "/v1/auth/otp/verify",
      payload: { phone, code: codes.get(normalized)!, ...(as ? { as } : {}) },
    });
    if (r2.statusCode !== 200) throw new Error(`verify failed: ${r2.body}`);
    const body = r2.json();
    return { token: body.token as string, userId: body.user.id as string };
  }

  async function staff(phone: string, role: string) {
    const n = normalizeSaudiMobile(phone)!;
    const [u] = await db.query<{ id: string }>("INSERT INTO users (phone, role, display_name) VALUES ($1,'staff','موظف تجريبي') RETURNING id", [n]);
    await db.query("INSERT INTO staff (user_id, role) VALUES ($1,$2)", [u.id, role]);
    return signIn(phone);
  }

  /** extraDocs: مستندات اختيارية مقبولة وسارية (مثل cargo_insurance) تغطي اشتراطات الطلبات (القرار ٧٤). */
  async function verifiedProvider(phone: string, categories: string[] = ["transport"], extraDocs: string[] = []) {
    const s = await signIn(phone, "provider");
    const r = await app.inject({
      method: "PUT",
      url: "/v1/provider/profile",
      headers: auth(s.token),
      payload: { ...providerProfile, tradeName: `مزوّد ${phone.slice(-4)}`, categories },
    });
    if (r.statusCode !== 200) throw new Error(`provider profile failed: ${r.body}`);
    const providerId = r.json().provider.id as string;
    for (const docType of [...requiredDocsFor(categories), ...extraDocs]) {
      await db.query(
        `INSERT INTO provider_documents (provider_id, doc_type, storage_key, mime_type, size_bytes, expires_on, status, reviewed_at)
         VALUES ($1,$2,gen_random_uuid()::text,'application/pdf',10,'2030-01-01','approved',now())`,
        [providerId, docType],
      );
    }
    await db.query("UPDATE providers SET status='verified', verified_at=now() WHERE id=$1", [providerId]);
    return { ...s, providerId };
  }

  async function factory(phone: string, name = `مصنع ${phone.slice(-4)}`) {
    const s = await signIn(phone);
    const r = await app.inject({
      method: "PUT",
      url: "/v1/factory",
      headers: auth(s.token),
      payload: { name, commercialRegister: "1010000000", vatNumber: "300000000000003" },
    });
    if (r.statusCode !== 200) throw new Error(`factory profile failed: ${r.body}`);
    return { ...s, factoryId: r.json().factory.id as string };
  }

  return {
    app,
    db,
    storage,
    config,
    clock,
    codes,
    signIn,
    staff,
    verifiedProvider,
    factory,
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });

export const validRequest = {
  category: "transport",
  typeId: "flatbed",
  details: "نقل ماكينة من المصنع إلى الرياض",
  area: "المرحلة الثانية",
  location: "مدينة سدير الصناعية، المرحلة الثانية، مصنع ١٤",
  when: "tomorrow",
} as const;

/** يبني طلب multipart (حقول + ملف) لـ app.inject. */
export function multipart(fields: Record<string, string>, file?: { bytes: Buffer; name?: string; type?: string }) {
  const boundary = "----mazoodtest" + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  if (file) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name ?? "doc.pdf"}"\r\nContent-Type: ${file.type ?? "application/pdf"}\r\n\r\n`,
      ),
      file.bytes,
      Buffer.from("\r\n"),
    );
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

export const PDF = Buffer.from("%PDF-1.4\n% مستند تجريبي\n%%EOF");
/** مقطع PNG (الطول والنوع والبيانات، وCRC أصفار: الخادم ما يفحص CRC). */
const pngChunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
};
/** PNG بهيكل سليم (لازم لتنظيف البيانات الوصفية، القرار ٦٢)، وفيه مقطع نص «Location» عشان نتأكد إنه ينشال. */
export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])),
  pngChunk("tEXt", Buffer.from("Location\0Sudair 26.1N 45.9E", "latin1")),
  pngChunk("IDAT", Buffer.from([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
  pngChunk("IEND", Buffer.alloc(0)),
]);

/** بيانات مزوّد تجريبية (أرقام بشكل صحيح فقط، مو لشخص حقيقي). */
export const providerProfile = {
  tradeName: "مؤسسة النقل التجريبية",
  ownerName: "صاحب حساب تجريبي",
  idType: "national_id",
  idNumber: "1000000001",
  commercialRegister: "1010000001",
  categories: ["cleaning"],
};
