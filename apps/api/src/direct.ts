// «اطلب من نفس المزوّد» (القرار ٦٧، docs/plans/launch-readiness.md البند ج٢).
//  - العميل يختار مزوّد «تعامل معه»: انقبل له عرض عند هذا العميل (طلب منفّذ ما اعتذر عنه)،
//    أو سجّل من رابط «ادعُ مزوّدك» اللي أرسله هذا العميل (القرار ٦٦).
//  - الطلب يروح لهذا المزوّد بس لمدة directRequestMinutes، وبعدها ينفتح للمزوّدين المؤهّلين كلهم.
//  - ما فيه أي استثناء: المزوّد لازم يكون موثّق فعليًا ويغطي قسم الطلب، والعرض يمشي بنفس القواعد.
//  - المدينة ما نشرطها على المزوّد المختار: العميل يعرفه ويبيه، حتى لو مدينته مو مسجّلة عنده.
import { allCoveredRequirements } from "@mazood/shared";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { todayRiyadh } from "./http.ts";
import { providerIsActive } from "./orders.ts";
import { loadDocs, summarize, type ProviderRow } from "./providers.ts";

export type MyProvider = { id: string; name: string; categories: string[]; active: boolean; jobs: number; invited: boolean };

/** مزوّدين العميل: اللي اشتغلوا عنده، واللي سجّلوا من رابط دعوته. الأحدث أول. */
export async function myProviders(db: Db, factoryId: string, now: Date): Promise<MyProvider[]> {
  const rows = await db.query<{ id: string; name: string; categories: string[]; jobs: number; invited: boolean }>(
    `SELECT p.id, p.trade_name AS name, p.categories,
            (SELECT count(*)::int FROM orders o WHERE o.provider_id = p.id AND o.factory_id = $1 AND o.state <> 'withdrawn') AS jobs,
            EXISTS (SELECT 1 FROM users u JOIN invite_links l ON l.id = u.invite_link_id
                     WHERE u.id = p.user_id AND l.factory_id = $1) AS invited
       FROM providers p
      WHERE p.status = 'verified'
        AND (EXISTS (SELECT 1 FROM orders o WHERE o.provider_id = p.id AND o.factory_id = $1 AND o.state <> 'withdrawn')
             OR EXISTS (SELECT 1 FROM users u JOIN invite_links l ON l.id = u.invite_link_id
                         WHERE u.id = p.user_id AND l.factory_id = $1))
      ORDER BY (SELECT max(o.accepted_at) FROM orders o WHERE o.provider_id = p.id AND o.factory_id = $1) DESC NULLS LAST, p.trade_name
      LIMIT 50`,
    [factoryId],
  );
  const out: MyProvider[] = [];
  for (const r of rows) out.push({ ...r, active: await providerIsActive(db, r.id, now) });
  return out;
}

/** يتأكد إن المزوّد المختار من مزوّدين العميل، وموثّق فعليًا، ويغطي القسم. غير كذا: خطأ واحد واضح. */
export async function assertDirectProvider(
  db: Db,
  factoryId: string,
  providerId: string,
  category: string,
  now: Date,
  requirements: readonly string[] = [],
): Promise<void> {
  const p = (await myProviders(db, factoryId, now)).find((x) => x.id === providerId);
  if (!p || !p.active || !p.categories.includes(category)) throw new ApiError(400, "direct_provider_unavailable");
  // نفس اشتراطات الطلب على المزوّد المختار (قرار المالك ٥): لازم مستنداته تغطيها.
  if (requirements.length) {
    const [row] = await db.query<ProviderRow>("SELECT * FROM providers WHERE id=$1", [providerId]);
    const s = summarize(row, await loadDocs(db, providerId), todayRiyadh(now));
    const covered = allCoveredRequirements(s.coveringDocs);
    if (!requirements.every((r) => covered.includes(r))) throw new ApiError(400, "direct_provider_requirements");
  }
}

/**
 * المهمة الدورية: الطلبات اللي خلصت مدتها عند المزوّد المختار تنفتح للكل (والتنبيه في events.directOpened).
 * آمنة لو اشتغلت مرتين: direct_opened_at ينكتب مرة وحدة. الطلب اللي انقبل أو انلغى قبلها ما يرجع.
 */
export async function openDirectRequestsDue(db: Db, now: Date): Promise<string[]> {
  const rows = await db.query<{ id: string; status: string }>(
    `UPDATE requests SET direct_opened_at = $1
      WHERE direct_until <= $1 AND direct_opened_at IS NULL
      RETURNING id, status`,
    [now],
  );
  return rows.filter((r) => r.status === "awaiting_offers").map((r) => r.id);
}
