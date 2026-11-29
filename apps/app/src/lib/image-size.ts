// تصغير الصور قبل الرفع (القرار ٦٣): صورة الجوال من ٣ إلى ٨ ميقا، وأغلبها تفاصيل ما يحتاجها المزوّد.
// نصغّر أطول ضلع لـ ١٦٠٠ بكسل (يكفي يقرا لوحة أو يشوف عطل بوضوح)، فالرفع أسرع والتخزين أرخص.

/** أطول ضلع بعد التصغير. */
export const PHOTO_MAX_EDGE = 1600;
/** جودة JPEG بعد التصغير (٠ إلى ١): ٠٫٨ ما يبان فيها فرق للعين، وحجمها أقل بكثير. */
export const PHOTO_JPEG_QUALITY = 0.8;

/**
 * التصغير المطلوب عشان الصورة تدخل في maxEdge، مع حفظ النسبة.
 * يرجّع ضلع واحد بس (العرض أو الطول) والمكتبة تحسب الثاني. null: الصورة أصغر من الحد، ما تحتاج تصغير.
 */
export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE): { width: number } | { height: number } | null {
  if (!(width > 0 && height > 0)) return null;
  if (Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}
