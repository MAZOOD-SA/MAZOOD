// «يرد عادةً خلال X» (القرار ٧٠، docs/plans/launch-readiness.md البند ج٥).
// الوسيط (مو المتوسط، عشان عرض واحد متأخر ما يخرّب الرقم) للوقت بين ما صار الطلب ظاهر للمزوّد
// وأول عرض أرسله، في آخر ٩٠ يوم. الطلب المباشر (القرار ٦٧): للمزوّدين الثانيين يبدأ العد من انفتاحه للكل.
// أقل من ٣ عروض: ما نعرض رقم (عينة صغيرة تضلّل). وأكثر من ٤٨ ساعة: ما نعرضه (ما يفيد العميل).
import type { Db } from "./db.ts";

export const RESPONSE_MIN_SAMPLE = 3;
export const RESPONSE_WINDOW_DAYS = 90;
const MAX_SHOWN_MINUTES = 48 * 60;

/** الوسيط بالدقائق، أو null لو العينة صغيرة أو الرقم كبير. */
export async function providerResponseMinutes(db: Db, providerId: string, now: Date): Promise<number | null> {
  const [r] = await db.query<{ n: number; median: number | null }>(
    `SELECT count(*)::int AS n,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (o.created_at - seen.at)) / 60) AS median
       FROM offers o
       JOIN requests rq ON rq.id = o.request_id
       CROSS JOIN LATERAL (SELECT CASE
                 WHEN rq.direct_until IS NOT NULL AND rq.direct_provider_id IS DISTINCT FROM o.provider_id THEN rq.direct_until
                 ELSE rq.created_at END AS at) seen
      WHERE o.provider_id = $1
        AND o.created_at > ($2::timestamptz - make_interval(days => $3::int))
        AND o.created_at >= seen.at`,
    [providerId, now, RESPONSE_WINDOW_DAYS],
  );
  if (!r || r.n < RESPONSE_MIN_SAMPLE || r.median == null) return null;
  const minutes = Math.max(1, Math.round(Number(r.median)));
  return minutes > MAX_SHOWN_MINUTES ? null : minutes;
}
