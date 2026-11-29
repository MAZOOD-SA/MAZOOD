import { describe, expect, it } from "vitest";
import { compareOffers, type ComparableOffer } from "./offer-compare";

const offer = (id: string, sar: number, hours: number, rating: number | null = null): ComparableOffer => ({
  id,
  price: { amountHalalas: sar * 100 },
  durationHours: hours,
  provider: { rating: rating === null ? null : { average: rating, count: 3 } },
});

describe("مقارنة العروض", () => {
  it("ثلاث عروض مختلفة: كل شارة لعرض واحد، والفرق عن الأرخص صحيح", () => {
    const r = compareOffers([offer("a", 2300, 10, 4.8), offer("b", 2450, 8, 4.3), offer("c", 2600, 6, null)]);
    expect(r.a).toEqual({
      highlights: ["cheapest", "topRated"],
      overCheapestHalalas: 0,
    });
    expect(r.b).toEqual({ highlights: [], overCheapestHalalas: 15000 });
    expect(r.c).toEqual({
      highlights: ["fastest"],
      overCheapestHalalas: 30000,
    });
  });

  it("عرض واحد بس: ما فيه شارات ولا فروق", () => {
    expect(compareOffers([offer("a", 500, 2, 5)])).toEqual({
      a: { highlights: [], overCheapestHalalas: 0 },
    });
  });

  it("تعادل في السعر: ما يطلع «أرخص» لأحد، والفرق صفر للمتعادلين", () => {
    const r = compareOffers([offer("a", 1000, 5), offer("b", 1000, 3), offer("c", 1200, 9)]);
    expect(r.a.highlights).not.toContain("cheapest");
    expect(r.b.highlights).toEqual(["fastest"]);
    expect(r.a.overCheapestHalalas).toBe(0);
    expect(r.b.overCheapestHalalas).toBe(0);
    expect(r.c.overCheapestHalalas).toBe(20000);
  });

  it("تعادل في المدة: ما يطلع «أسرع» لأحد", () => {
    const r = compareOffers([offer("a", 900, 4), offer("b", 1000, 4)]);
    expect(r.a.highlights).toEqual(["cheapest"]);
    expect(r.b.highlights).toEqual([]);
  });

  it("ما فيه تقييمات: ما يطلع «أعلى تقييم»", () => {
    const r = compareOffers([offer("a", 900, 4), offer("b", 1000, 5)]);
    expect(Object.values(r).flatMap((x) => x.highlights)).not.toContain("topRated");
  });

  it("تقييم بعدد صفر ما ينحسب", () => {
    const zero: ComparableOffer = {
      ...offer("b", 1000, 5),
      provider: { rating: { average: 5, count: 0 } },
    };
    const r = compareOffers([offer("a", 900, 4, 3), zero]);
    expect(r.a.highlights).toContain("topRated");
    expect(r.b.highlights).toEqual([]);
  });
});
