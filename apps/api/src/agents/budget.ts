// الحد الشهري لتكلفة الوكلاء (القرار ٦٤). الشهر بتوقيت الرياض.
// قبل كل استدعاء: لو وصلت التكلفة الحد، الوكيل ما يشتغل والمنصة تكمّل يدوي.
// وعند ٨٠٪ و١٠٠٪ ينحفظ تنبيه مرة وحدة في الشهر (ai_budget_alerts) ويتسجّل في سجل الإجراءات،
// ولوحة المالك تعرضه في «بانتظار قرارك» (الخطوة ٥ في docs/plans/ai-native.md).
import { audit } from "../audit.ts";
import type { Db } from "../db.ts";

/** ريال = ١٠٠ هللة، والريال مربوط بالدولار على ٣٫٧٥، فالدولار = ٣٧٥ هللة. */
export const HALALAS_PER_USD = 375;

export function microUsdToHalalas(micro: number): number {
  return Math.ceil((micro * HALALAS_PER_USD) / 1_000_000);
}

/** الشهر بتوقيت الرياض (UTC+3 بدون توقيت صيفي)، بصيغة 2026-11. */
export function riyadhMonth(now: Date): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 7);
}

/** بداية الشهر بتوقيت الرياض، كوقت UTC. */
function riyadhMonthStart(now: Date): Date {
  return new Date(`${riyadhMonth(now)}-01T00:00:00+03:00`);
}

export async function spentThisMonthHalalas(db: Db, now: Date): Promise<number> {
  const [r] = await db.query<{ micro: string | null }>("SELECT sum(cost_micro_usd)::text AS micro FROM ai_calls WHERE at >= $1", [riyadhMonthStart(now)]);
  return microUsdToHalalas(Number(r?.micro ?? 0));
}

export async function budgetStatus(db: Db, capHalalas: number, now: Date) {
  const spentHalalas = await spentThisMonthHalalas(db, now);
  return { spentHalalas, capHalalas, allowed: spentHalalas < capHalalas, month: riyadhMonth(now) };
}

/** يسجّل تنبيه ٨٠٪ أو ١٠٠٪ لو الشهر وصله ولسه ما انسجل. آمن لو اشتغل أكثر من مرة. */
export async function recordBudgetAlerts(db: Db, capHalalas: number, now: Date): Promise<number[]> {
  if (capHalalas <= 0) return [];
  const { spentHalalas, month } = await budgetStatus(db, capHalalas, now);
  const reached = [80, 100].filter((level) => spentHalalas * 100 >= capHalalas * level);
  const added: number[] = [];
  for (const level of reached) {
    const rows = await db.query(
      "INSERT INTO ai_budget_alerts (month, level, at, spent_halalas, cap_halalas) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING level",
      [month, level, now, spentHalalas, capHalalas],
    );
    if (rows.length) {
      added.push(level);
      await audit(db, { id: null, role: "system" }, "ai.budget_alert", { type: "ai_budget", id: month }, { level, spentHalalas, capHalalas });
    }
  }
  return added;
}
