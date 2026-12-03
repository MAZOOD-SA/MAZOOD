// مدة استقبال العروض (القرار ٦٨، docs/plans/launch-readiness.md البند ج٣).
// العميل يختار: «ساعتين»، أو «لين آخر اليوم»، أو «أول ٣ عروض»، أو بدون تحديد (لين تخلص مدة الطلب).
// القاعدة المهمة: الطلب ما يقفل على المزوّدين إلا وعليه عرض واحد على الأقل. لو خلصت المدة بدون
// عروض، يبقى مفتوح عادي لين مدة الطلب (ولا مرة طريق مسدود). والعميل يقبل أي وقت قبل ما ينتهي الطلب.
import { z } from "zod";

export const OFFER_WINDOWS = ["open", "2h", "today", "first3"] as const;
export type OfferWindow = (typeof OFFER_WINDOWS)[number];
export const offerWindowSchema = z.enum(OFFER_WINDOWS);

const HOUR = 3600_000;
/** الرياض UTC+3 طول السنة (ما فيه توقيت صيفي). */
const RIYADH_OFFSET = 3 * HOUR;

/** نهاية اليوم بتوقيت الرياض، وبالأقل ساعة من الحين (لو الطلب انرفع آخر الليل). */
export function endOfRiyadhDay(now: Date): Date {
  const local = new Date(now.getTime() + RIYADH_OFFSET);
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 23, 59, 0) - RIYADH_OFFSET;
  return new Date(Math.max(end, now.getTime() + HOUR));
}

/** وش ينحفظ مع الطلب. */
export function offerWindowFor(w: OfferWindow | undefined, now: Date): { offersUntil: Date | null; offerLimit: number | null } {
  switch (w) {
    case "2h":
      return { offersUntil: new Date(now.getTime() + 2 * HOUR), offerLimit: null };
    case "today":
      return { offersUntil: endOfRiyadhDay(now), offerLimit: null };
    case "first3":
      return { offersUntil: null, offerLimit: 3 };
    default:
      return { offersUntil: null, offerLimit: null };
  }
}

/** هل قفل استقبال العروض؟ ما يقفل أبدًا والطلب بدون عروض. */
export function offersClosed(r: { offersUntil?: Date | string | null; offerLimit?: number | null }, liveOffers: number, now: Date): boolean {
  if (liveOffers === 0) return false;
  if (r.offerLimit != null && liveOffers >= r.offerLimit) return true;
  return r.offersUntil != null && new Date(r.offersUntil).getTime() <= now.getTime();
}
