// نقطة التشغيل: pnpm --filter @mazood/api dev
import { normalizeSaudiMobile } from "@mazood/shared";
import { buildApp } from "./app.ts";
import { startScheduledJobs } from "./jobs.ts";
import { expoPush, noPush } from "./notify.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./migrate.ts";
import { openDb } from "./open-db.ts";
import { consoleSms, noSms, taqnyatSms, type SmsSender } from "./sms.ts";
import { diskStorage, memoryStorage } from "./storage.ts";
import { TRAINING_OTP } from "./auth.ts";
import { consoleEmail, noEmail } from "./email.ts";
import { assertInstance, resetTraining } from "./training.ts";

const config = loadConfig(process.env);
const db = await openDb(config);
// تشغيل التحديثات تلقائيًا عند البدء (آمن: كل ملف يطبَّق مرة وحدة).
await migrate(db, (m) => console.log(m));
// الحماية (training.ts): خادم التدريب ما يشتغل على قاعدة حقيقية، والخادم الحقيقي ما يشتغل على قاعدة تدريب.
await assertInstance(db, config.mazoodEnv);
const training = config.mazoodEnv === "training";
if (training) console.log(`[تدريب] بيئة التدريب: ما يطلع أي رسالة أو إشعار أو إيميل، ورمز الدخول ${TRAINING_OTP}`);

// للتطوير والتجربة فقط: DEV_OWNER_PHONE يضيف هذا الرقم كمالك عند التشغيل، عشان تقدر تدخل اللوحة
// على القاعدة التجريبية اللي في الذاكرة. ممنوع في الإنتاج (هناك نستخدم pnpm api:add-staff).
const devOwner = process.env.DEV_OWNER_PHONE ? normalizeSaudiMobile(process.env.DEV_OWNER_PHONE) : null;
if (devOwner && config.env !== "production") {
  await db.query(`INSERT INTO users (phone, role, display_name) VALUES ($1,'staff','المالك (تجربة)') ON CONFLICT (phone) DO NOTHING`, [devOwner]);
  await db.query(`INSERT INTO staff (user_id, role) SELECT id, 'owner' FROM users WHERE phone=$1 AND role='staff' ON CONFLICT (user_id) DO NOTHING`, [
    devOwner,
  ]);
  console.log(`[تطوير] ${devOwner} مضاف كمالك`);
}

// الرسائل النصية (docs/deploy.md): تقنيات في الإنتاج، والطرفية في التطوير. config.ts يتأكد إن المفاتيح موجودة.
const sms: SmsSender = training
  ? { async send() {} } // بيئة التدريب: ما نرسل شي للعالم أبدًا (الرمز ثابت ومكتوب في الدليل).
  : config.smsProvider === "taqnyat"
    ? taqnyatSms({ token: config.taqnyatApiToken!, sender: config.smsSenderName! })
    : config.smsProvider === "console"
      ? consoleSms()
      : noSms();
// التخزين الخاص للمستندات: مجلد على الخادم (خارج أي مجلد يُعرض للعامة). بدون STORAGE_DIR (تطوير): في الذاكرة.
const storage = config.storageDir ? diskStorage(config.storageDir) : memoryStorage();
// بيئة تدريب فاضية (أول تشغيل، أو قاعدة في الذاكرة): نعبّيها بالبيانات الوهمية مباشرة.
if (training) {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM users");
  if (n === 0) console.log("[تدريب] عبّينا البيانات الوهمية:", await resetTraining(db, storage, config));
}
// الإيميل (التقرير الأسبوعي): console للتطوير، وبدونه التقرير يوصل تنبيه داخل التطبيق. التدريب: none دائمًا (config.ts).
const email = config.emailProvider === "console" ? consoleEmail() : noEmail;
const app = await buildApp({ db, sms, config, storage, email });

if (!config.databaseUrl) {
  app.log.warn("DATABASE_URL غير مضبوط: نستخدم قاعدة بيانات تجريبية داخل العملية (للتطوير فقط)");
}
await app.listen({ port: config.port, host: config.host });
// المهام الدورية (التأكيد التلقائي، وانتهاء الطلبات): كل دقيقة. شرحها في jobs.ts.
// والتنبيهات: الرسائل النصية من نفس مزوّد رمز الدخول، وإشعارات الجوال من Expo لو مفعّلة (PUSH_PROVIDER).
const push = config.pushProvider === "expo" && !training ? expoPush(config.expoAccessToken) : noPush;
const stopJobs = startScheduledJobs(db, () => new Date(), app.log, { sms, push, email, storage, config });

// إيقاف نظيف (docs/deploy.md): الاستضافة ترسل SIGTERM قبل ما تبدّل النسخة. نوقف استقبال الطلبات الجديدة،
// ونخلّص اللي شغالة، ونقفل قاعدة البيانات، بدل ما ينقطع طلب في نصه.
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  app.log.info(`${signal}: إيقاف الخادم`);
  stopJobs();
  try {
    await app.close();
    await db.close();
  } finally {
    process.exit(0);
  }
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
