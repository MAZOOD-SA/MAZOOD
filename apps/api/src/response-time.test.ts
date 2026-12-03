// «يرد عادةً خلال X» (القرار ٧٠): الوسيط من ٣ عروض وفوق، وما يطلع للمزوّد الجديد.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let factory: { token: string };
let fast: { token: string; providerId: string };
let fresh: { token: string; providerId: string };
const offer = { priceHalalas: 70_000, durationHours: 5 };

const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0526000001", "مصنع السرعة");
  fast = await ctx.verifiedProvider("0566000001");
  fresh = await ctx.verifiedProvider("0566000002");
});
afterAll(async () => {
  await ctx.close();
});

describe("وقت الرد", () => {
  it("الوسيط بعد ٣ عروض، والجديد بدون رقم", async () => {
    // ردود بعد ١٠ و٢٠ و٩٠٠ دقيقة: الوسيط ٢٠ (العرض المتأخر ما يخرّبه).
    for (const wait of [10, 20, 900]) {
      const id = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id as string;
      ctx.clock.advance(wait * 60_000);
      expect((await call("POST", `/v1/provider/requests/${id}/offers`, fast.token, offer)).statusCode).toBe(201);
    }
    const id = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id as string;
    ctx.clock.advance(5 * 60_000);
    await call("POST", `/v1/provider/requests/${id}/offers`, fast.token, offer);
    await call("POST", `/v1/provider/requests/${id}/offers`, fresh.token, offer);
    const offers = (await call("GET", `/v1/requests/${id}`, factory.token)).json().offers as {
      provider: { tradeName: string; responseMinutes: number | null };
    }[];
    const byName = Object.fromEntries(offers.map((o) => [o.provider.tradeName, o.provider.responseMinutes]));
    // أربع عروض الحين: ٥، ١٠، ٢٠، ٩٠٠ ← الوسيط ١٥.
    expect(byName["مزوّد 0001"]).toBe(15);
    expect(byName["مزوّد 0002"]).toBeNull();
  });
});
