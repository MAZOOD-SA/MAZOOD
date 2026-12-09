// كل الإعدادات من متغيرات البيئة. القيم السرية ما تنكتب في الكود أبدًا (شوف .env.example).
// في الإنتاج: الخادم يرفض يشتغل إذا نقص شي مهم، بدل ما يشتغل بإعداد ضعيف.
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().optional(),
  AUTH_SECRET: z.string().optional(),
  CORS_ORIGINS: z.string().default(""),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  /** مزوّد الرسائل (docs/deploy.md): taqnyat = تقنيات. console للتطوير بس. none = بدون رسائل (الدخول ما يشتغل). */
  SMS_PROVIDER: z.enum(["console", "none", "taqnyat"]).default("console"),
  /** سرّي: رمز Bearer من بوابة تقنيات (المطوّرين ← التطبيقات). */
  TAQNYAT_API_TOKEN: z.string().optional(),
  /** اسم المرسل المعتمد في حساب الرسائل (مثل MAZWAD). لازم يكون مسجّل ومفعّل عند المزوّد. */
  SMS_SENDER_NAME: z.string().max(11).optional(),
  DATA_ENCRYPTION_KEY: z.string().optional(),
  STORAGE_DIR: z.string().optional(),
  /** إشعارات الجوال عن طريق Expo (القرار ٤٩). مقفولة لين ينفتح حساب Expo وFirebase باسم الشركة. */
  PUSH_PROVIDER: z.enum(["expo", "none"]).default("none"),
  /** اختياري: رمز وصول Expo لو فعّلنا «Enhanced Security for Push» في حساب Expo. سرّي. */
  EXPO_ACCESS_TOKEN: z.string().optional(),
  /** خدمة الذكاء الاصطناعي للوكلاء (القرار ٦٤). none = الوكلاء مقفولين والمنصة تشتغل يدوي. */
  AI_PROVIDER: z.enum(["anthropic", "none"]).default("none"),
  /** مفتاح Claude API باسم الشركة. سرّي، وفي الخادم بس. */
  ANTHROPIC_API_KEY: z.string().optional(),
  /**
   * نوع الخادم (المرحلة ٧): live = المنصة الحقيقية. training = بيئة التدريب (بيانات وهمية، ورمز دخول ثابت،
   * وما يطلع أي رسالة أو إشعار أو إيميل للعالم). الخادم يرفض يشتغل لو القاعدة من النوع الثاني (training.ts).
   */
  MAZOOD_ENV: z.enum(["live", "training"]).default("live"),
  /** سرّي: مفتاح تشفير «تصدير كل البيانات»، نفس مفتاح النسخ الاحتياطي (docs/backup.md). بدونه التصدير مقفول. */
  BACKUP_ENCRYPTION_KEY: z.string().optional(),
  /** إرسال الإيميل (التقرير الأسبوعي). console للتطوير بس. none = بدون إيميل (التقرير يوصل تنبيه داخل التطبيق). */
  EMAIL_PROVIDER: z.enum(["console", "none"]).default("none"),
  /** عنوان الخادم العام (مثل https://api.mazood.sa)، لروابط تأكيد الإيميل. */
  PUBLIC_API_URL: z.string().optional(),
});

export type Config = {
  env: "development" | "test" | "production";
  port: number;
  host: string;
  databaseUrl?: string;
  pgliteDir?: string;
  authSecret: string;
  corsOrigins: string[];
  trustProxy: boolean;
  smsProvider: "console" | "none" | "taqnyat";
  taqnyatApiToken?: string;
  smsSenderName?: string;
  dataEncryptionKey: string;
  /** مجلد التخزين الخاص للمستندات. فاضي في التطوير = في الذاكرة (ينمسح مع كل تشغيل). */
  storageDir?: string;
  pushProvider: "expo" | "none";
  expoAccessToken?: string;
  aiProvider: "anthropic" | "none";
  anthropicApiKey?: string;
  /** live أو training (بيئة التدريب). */
  mazoodEnv: "live" | "training";
  backupEncryptionKey?: string;
  emailProvider: "console" | "none";
  publicApiUrl: string;
};

const DEV_SECRET = "dev-only-secret-do-not-use-in-production-0000";
const DEV_DATA_KEY = "dev-only-data-key-do-not-use-in-production-000";

export function loadConfig(env: Record<string, string | undefined>): Config {
  const e = schema.parse(env);
  const prod = e.NODE_ENV === "production";
  const problems: string[] = [];

  if (prod && !e.DATABASE_URL) problems.push("DATABASE_URL مطلوب في الإنتاج");
  if (prod && (!e.AUTH_SECRET || e.AUTH_SECRET.length < 32)) problems.push("AUTH_SECRET مطلوب في الإنتاج (٣٢ حرف أو أكثر)");
  if (prod && e.SMS_PROVIDER === "console" && e.MAZOOD_ENV === "live") problems.push("SMS_PROVIDER=console ممنوع في الإنتاج: الرمز كان راح يطلع في السجلات");
  if (prod && !e.CORS_ORIGINS) problems.push("CORS_ORIGINS مطلوب في الإنتاج");
  // النطاق (docs/deploy.md): في الإنتاج كل عنوان لازم يكون https، وبدون * وبدون مسار.
  if (prod && e.CORS_ORIGINS) {
    for (const o of e.CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) problems.push(`CORS_ORIGINS: «${o}» لازم يكون https://النطاق بدون مسار`);
    }
  }
  if (e.SMS_PROVIDER === "taqnyat" && !e.TAQNYAT_API_TOKEN) problems.push("TAQNYAT_API_TOKEN مطلوب لما SMS_PROVIDER=taqnyat");
  if (e.SMS_PROVIDER === "taqnyat" && !e.SMS_SENDER_NAME) problems.push("SMS_SENDER_NAME مطلوب لما SMS_PROVIDER=taqnyat (اسم المرسل المعتمد)");
  if (prod && (!e.DATA_ENCRYPTION_KEY || e.DATA_ENCRYPTION_KEY.length < 32)) problems.push("DATA_ENCRYPTION_KEY مطلوب في الإنتاج (٣٢ حرف أو أكثر)");
  if (prod && e.DATA_ENCRYPTION_KEY && e.DATA_ENCRYPTION_KEY === e.AUTH_SECRET) problems.push("DATA_ENCRYPTION_KEY لازم يختلف عن AUTH_SECRET");
  if (prod && !e.STORAGE_DIR) problems.push("STORAGE_DIR مطلوب في الإنتاج (مكان حفظ المستندات)");
  if (e.AUTH_SECRET && e.AUTH_SECRET.length < 32) problems.push("AUTH_SECRET أقصر من ٣٢ حرف");
  if (e.AI_PROVIDER === "anthropic" && !e.ANTHROPIC_API_KEY) problems.push("ANTHROPIC_API_KEY مطلوب لما AI_PROVIDER=anthropic");
  if (e.BACKUP_ENCRYPTION_KEY && e.BACKUP_ENCRYPTION_KEY.length < 32) problems.push("BACKUP_ENCRYPTION_KEY أقصر من ٣٢ حرف");
  if (prod && e.BACKUP_ENCRYPTION_KEY && [e.AUTH_SECRET, e.DATA_ENCRYPTION_KEY].includes(e.BACKUP_ENCRYPTION_KEY))
    problems.push("BACKUP_ENCRYPTION_KEY لازم يختلف عن AUTH_SECRET وDATA_ENCRYPTION_KEY");
  if (prod && e.EMAIL_PROVIDER === "console" && e.MAZOOD_ENV === "live")
    problems.push("EMAIL_PROVIDER=console ممنوع في الإنتاج: رابط التأكيد كان راح يطلع في السجلات");
  if (prod && e.PUBLIC_API_URL && !/^https:\/\//.test(e.PUBLIC_API_URL)) problems.push("PUBLIC_API_URL لازم يبدأ بـ https:// في الإنتاج");
  if (problems.length) throw new Error(`إعدادات غير صالحة:\n- ${problems.join("\n- ")}`);

  return {
    env: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    databaseUrl: e.DATABASE_URL,
    pgliteDir: e.PGLITE_DIR,
    authSecret: e.AUTH_SECRET ?? DEV_SECRET,
    corsOrigins: e.CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    trustProxy: e.TRUST_PROXY === "true",
    smsProvider: e.SMS_PROVIDER,
    taqnyatApiToken: e.TAQNYAT_API_TOKEN,
    smsSenderName: e.SMS_SENDER_NAME,
    dataEncryptionKey: e.DATA_ENCRYPTION_KEY ?? DEV_DATA_KEY,
    storageDir: e.STORAGE_DIR,
    pushProvider: e.PUSH_PROVIDER,
    expoAccessToken: e.EXPO_ACCESS_TOKEN,
    aiProvider: e.AI_PROVIDER,
    anthropicApiKey: e.ANTHROPIC_API_KEY,
    mazoodEnv: e.MAZOOD_ENV,
    backupEncryptionKey: e.BACKUP_ENCRYPTION_KEY,
    // بيئة التدريب ما ترسل إيميل للعالم أبدًا، مهما كان الإعداد.
    emailProvider: e.MAZOOD_ENV === "training" ? "none" : e.EMAIL_PROVIDER,
    publicApiUrl: (e.PUBLIC_API_URL ?? `http://localhost:${e.PORT}`).replace(/\/$/, ""),
  };
}
