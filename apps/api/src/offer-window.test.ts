// مدة استقبال العروض (القرار ٦٨): ساعتين، أو لين آخر اليوم، أو أول ٣ عروض.
// ولا يقفل الطلب على المزوّدين وهو بدون عروض (ولا مرة طريق مسدود).
import { endOfRiyadhDay, offersClosed, offerWindowFor } from "@mazood/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

describe("القاعدة", () => {
  const now = new Date("2026-12-03T10:00:00Z"); // ١ الظهر في الرياض
  it("آخر اليوم بتوقيت الرياض، وبالأقل ساعة", () => {
    expect(endOfRiyadhDay(now).toISOString()).toBe("2026-12-03T20:59:00.000Z");
    const late = new Date("2026-12-03T20:30:00Z"); // ١١:٣٠ الليل
    expect(endOfRiyadhDay(late).toISOString()).toBe("2026-12-03T21:30:00.000Z");
  });
  it("ما يقفل بدون عروض، ويقفل بالعدد أو بالوقت", () => {
    const w = offerWindowFor("2h", now);
    const after = new Date(now.getTime() + 3 * 3600_000);
    expect(offersClosed(w, 0, after)).toBe(false);
    expect(offersClosed(w, 1, after)).toBe(true);
    expect(offersClosed(w, 1, now)).toBe(false);
    const f3 = offerWindowFor("first3", now);
    expect(offersClosed(f3, 2, now)).toBe(false);
    expect(offersClosed(f3, 3, now)).toBe(true);
    expect(offerWindowFor("open", now)).toEqual({ offersUntil: null, offerLimit: null });
  });
});

let ctx: TestCtx;
let factory: { token: string };
const providers: { token: string }[] = [];
const offer = { priceHalalas: 90_000, durationHours: 6 };

const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });
const visibleTo = async (token: string, id: string) =>
  (await call("GET", "/v1/provider/requests", token)).json().requests.some((x: { id: string }) => x.id === id);

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0524000001", "مصنع المدة");
  for (let i = 1; i <= 4; i++) providers.push(await ctx.verifiedProvider(`056400000${i}`));
});
afterAll(async () => {
  await ctx.close();
});

describe("في الخادم", () => {
  it("«أول ٣ عروض»: الرابع ما يشوفه ولا يقدر يرسل، واللي أرسلوا يشوفونه", async () => {
    const r = await call("POST", "/v1/requests", factory.token, { ...validRequest, offerWindow: "first3" });
    expect(r.statusCode).toBe(201);
    expect(r.json().request.offerLimit).toBe(3);
    const id = r.json().request.id as string;
    for (const p of providers.slice(0, 3)) expect((await call("POST", `/v1/provider/requests/${id}/offers`, p.token, offer)).statusCode).toBe(201);
    expect(await visibleTo(providers[3].token, id)).toBe(false);
    const late = await call("POST", `/v1/provider/requests/${id}/offers`, providers[3].token, offer);
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe("offers_closed");
    expect(await visibleTo(providers[0].token, id)).toBe(true);
  });

  it("«ساعتين»: بعدها يقفل لو عليه عرض، ويبقى مفتوح لو ما عليه", async () => {
    const withOffer = (await call("POST", "/v1/requests", factory.token, { ...validRequest, offerWindow: "2h" })).json().request.id as string;
    const empty = (await call("POST", "/v1/requests", factory.token, { ...validRequest, offerWindow: "2h" })).json().request.id as string;
    expect((await call("POST", `/v1/provider/requests/${withOffer}/offers`, providers[0].token, offer)).statusCode).toBe(201);
    const seen = (await call("GET", "/v1/provider/requests", providers[1].token)).json().requests.find((x: { id: string }) => x.id === withOffer);
    expect(seen.offersUntil).toBeTruthy();

    ctx.clock.advance(2 * 3600_000 + 60_000);
    expect(await visibleTo(providers[1].token, withOffer)).toBe(false);
    expect((await call("POST", `/v1/provider/requests/${withOffer}/offers`, providers[1].token, offer)).statusCode).toBe(409);
    // بدون عروض: يبقى مفتوح، وأول عرض يوصل عادي.
    expect(await visibleTo(providers[1].token, empty)).toBe(true);
    expect((await call("POST", `/v1/provider/requests/${empty}/offers`, providers[1].token, offer)).statusCode).toBe(201);
    // والعميل يقبل عادي بعد ما قفل الاستقبال.
    const o = (await call("GET", `/v1/requests/${withOffer}`, factory.token)).json().offers[0].id as string;
    expect((await call("POST", `/v1/requests/${withOffer}/offers/${o}/accept`, factory.token)).statusCode).toBe(200);
  });

  it("قيمة غير معروفة تنرفض", async () => {
    expect((await call("POST", "/v1/requests", factory.token, { ...validRequest, offerWindow: "1h" })).statusCode).toBe(400);
  });
});
