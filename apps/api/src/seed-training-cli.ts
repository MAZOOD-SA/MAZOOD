// يرجّع بيئة التدريب لحالتها الأولى ويعبّيها بالبيانات الوهمية (docs/admin/training.md).
// الأمر:  MAZOOD_ENV=training pnpm seed:training
// يرفض يشتغل لو MAZOOD_ENV مو training، أو لو القاعدة مو قاعدة تدريب (training.ts): ما يمسح بيانات حقيقية أبدًا.
import { loadConfig } from "./config.ts";
import { openDb } from "./open-db.ts";
import { diskStorage, memoryStorage } from "./storage.ts";
import { resetTraining } from "./training.ts";

const config = loadConfig(process.env);
if (config.mazoodEnv !== "training") {
  console.error("هذا الأمر لبيئة التدريب بس: شغّله مع MAZOOD_ENV=training وقاعدة تدريب منفصلة (DATABASE_URL أو PGLITE_DIR).");
  process.exit(1);
}
if (!config.databaseUrl && !config.pgliteDir) {
  console.error("بدون DATABASE_URL أو PGLITE_DIR القاعدة في الذاكرة وتنمسح مع نهاية الأمر. الخادم بوضع التدريب يعبّي القاعدة الفاضية بنفسه.");
  process.exit(1);
}
const db = await openDb(config);
try {
  const storage = config.storageDir ? diskStorage(config.storageDir) : memoryStorage();
  console.log("تم:", await resetTraining(db, storage, config));
} catch (e) {
  console.error(`ما تم: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await db.close();
}
