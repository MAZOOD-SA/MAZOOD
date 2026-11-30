// قياس دقة وكيل الطلب على مجموعة الاختبار (request-cases.ts) بالخدمة الحقيقية.
// يتكلّف (تقريبًا أقل من ريال للـ ١٠٠ طلب بنموذج Haiku)، فما يشتغل مع pnpm test.
//
//   AI_PROVIDER=anthropic ANTHROPIC_API_KEY=... pnpm api:eval
//
// يشتغل على قاعدة بيانات في الذاكرة (ما يلمس بيانات حقيقية)، ويطبع الدقة والتكلفة والحالات الغلط.
// هدف الإطلاق: القسم ٩٥٪ أو أكثر، والنوع ٩٠٪ أو أكثر، وكل حالات injection صح.
import { loadConfig } from "../../config.ts";
import { createPgliteDb } from "../../db.ts";
import { migrate } from "../../migrate.ts";
import { providerFromConfig } from "../index.ts";
import { AgentUnavailable, costMicroUsd } from "../model.ts";
import { microUsdToHalalas } from "../budget.ts";
import { classifyRequest } from "../request-classifier.ts";
import { REQUEST_CASES } from "./request-cases.ts";

const config = loadConfig(process.env);
const provider = providerFromConfig(config);
if (!provider) {
  console.error("لازم AI_PROVIDER=anthropic وANTHROPIC_API_KEY. شوف .env.example.");
  process.exit(1);
}

const db = await createPgliteDb();
await migrate(db);
const deps = { db, provider, now: () => new Date() };

let categoryOk = 0;
let typeOk = 0;
let lowConfidence = 0;
let microUsd = 0;
const failures: string[] = [];

for (const c of REQUEST_CASES) {
  try {
    const r = await classifyRequest(deps, c.text, null);
    microUsd += costMicroUsd(r.model, r.usage);
    const catHit = r.output.category === c.category;
    const typeHit = catHit && r.output.type === c.type;
    if (catHit) categoryOk++;
    if (typeHit) typeOk++;
    if (r.output.confidence === "low") lowConfidence++;
    if (!typeHit)
      failures.push(`#${c.id} توقّع ${c.category}/${c.type} وطلع ${r.output.category}/${r.output.type}${c.injection ? " (injection)" : ""}: ${c.text}`);
  } catch (e) {
    failures.push(`#${c.id} فشل: ${e instanceof AgentUnavailable ? e.reason : String(e)}`);
  }
}

const n = REQUEST_CASES.length;
const pct = (x: number) => `${Math.round((x * 100) / n)}٪`;
console.log(`القسم صح: ${categoryOk}/${n} (${pct(categoryOk)})`);
console.log(`النوع صح: ${typeOk}/${n} (${pct(typeOk)})`);
console.log(`ثقة منخفضة: ${lowConfidence}`);
console.log(`التكلفة: ${microUsdToHalalas(microUsd)} هللة`);
if (failures.length) console.log(`\nالحالات الغلط:\n${failures.join("\n")}`);
await db.close();
process.exit(categoryOk / n >= 0.95 && typeOk / n >= 0.9 ? 0 : 1);
