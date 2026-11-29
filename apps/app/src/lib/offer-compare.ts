// مقارنة العروض (docs/plans/core-screens.md، الخطوة ٢): وش يميّز كل عرض عن الباقي، بحقائق رقمية بس.
// الشارة تقول «أرخص» أو «أسرع» أو «أعلى تقييم»، وما تقول «الأفضل»، عشان ما نوجّه العميل لعرض معيّن.
// لو تعادل عرضين في شي، ما يطلع لأحد شارة فيه: الشارة لازم تكون صادقة ١٠٠٪.

export type OfferHighlight = "cheapest" | "fastest" | "topRated";

export type ComparableOffer = {
  id: string;
  price: { amountHalalas: number };
  durationHours: number;
  provider: { rating: { average: number; count: number } | null };
};

export type OfferComparison = {
  highlights: OfferHighlight[];
  /** كم يزيد سعره عن أرخص عرض، بالهللة. صفر للأرخص (أو المتعادلين معه). */
  overCheapestHalalas: number;
};

/** العرض الوحيد اللي قيمته أعلى (أو أقل) من الكل. null لو تعادل أكثر من عرض أو ما فيه قيمة. */
function uniqueBest<T>(items: T[], value: (x: T) => number | null, better: (a: number, b: number) => boolean): T | null {
  let best: T | null = null;
  let bestValue: number | null = null;
  let tie = false;
  for (const item of items) {
    const v = value(item);
    if (v === null) continue;
    if (bestValue === null || better(v, bestValue)) {
      best = item;
      bestValue = v;
      tie = false;
    } else if (v === bestValue) {
      tie = true;
    }
  }
  return tie ? null : best;
}

/** يحسب لكل عرض شاراته وفرق سعره عن الأرخص. عرض واحد بس: ما فيه مقارنة، فما فيه شارات ولا فروق. */
export function compareOffers(offers: ComparableOffer[]): Record<string, OfferComparison> {
  const result: Record<string, OfferComparison> = {};
  for (const o of offers) result[o.id] = { highlights: [], overCheapestHalalas: 0 };
  if (offers.length < 2) return result;

  const lower = (a: number, b: number) => a < b;
  const higher = (a: number, b: number) => a > b;
  const cheapest = uniqueBest(offers, (o) => o.price.amountHalalas, lower);
  const fastest = uniqueBest(offers, (o) => o.durationHours, lower);
  const topRated = uniqueBest(offers, (o) => (o.provider.rating && o.provider.rating.count > 0 ? o.provider.rating.average : null), higher);

  if (cheapest) result[cheapest.id].highlights.push("cheapest");
  if (fastest) result[fastest.id].highlights.push("fastest");
  if (topRated) result[topRated.id].highlights.push("topRated");

  const minPrice = Math.min(...offers.map((o) => o.price.amountHalalas));
  for (const o of offers) result[o.id].overCheapestHalalas = o.price.amountHalalas - minPrice;
  return result;
}
