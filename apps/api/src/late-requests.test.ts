// تنبيه الفريق لما يتأخر أول عرض (القرار ٦٩): ساعتين في الدوام، مرة وحدة، ولمين عنده الصلاحية.
import { addWorkingMinutes } from "@mazood/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runScheduledJobs } from "./jobs.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

describe("دقائق الدوام (الرياض، ٨ الصبح إلى ٨ المساء)", () => {
  const at = (riyadh: string) => new Date(`${riyadh}+03:00`);
  it("داخل الدوام: ساعتين عادي", () => {
    expect(addWorkingMinutes(at("2026-12-03T10:00:00"), 120, 8, 20)).toEqual(at("2026-12-03T12:00:00"));
  });
  it("قرب نهاية الدوام: الباقي يكمل الصبح", () => {
    expect(addWorkingMinutes(at("2026-12-03T19:00:00"), 120, 8, 20)).toEqual(at("2026-12-04T09:00:00"));
  });
  it("بالليل: يبدأ العد من ٨ الصبح", () => {
    expect(addWorkingMinutes(at("2026-12-03T23:30:00"), 120, 8, 20)).toEqual(at("2026-12-04T10:00:00"));
    expect(addWorkingMinutes(at("2026-12-04T03:00:00"), 120, 8, 20)).toEqual(at("2026-12-04T10:00:00"));
  });
});

let ctx: TestCtx;
let factory: { token: string };
let support: { token: string; userId: string };
let verification: { token: string; userId: string };
let provider: { token: string };

const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });
const lateNotes = (userId: string) =>
  ctx.db.query<{ data: { title: string } }>("SELECT data FROM notifications WHERE user_id=$1 AND event='first_offer_late'", [userId]);

beforeAll(async () => {
  ctx = await createTestCtx();
  // الساعة ١٠ الصبح بالرياض، عشان الحساب يكون واضح.
  ctx.clock.now = new Date("2026-12-06T07:00:00Z");
  factory = await ctx.factory("0525000001", "مصنع ينتظر");
  support = await ctx.staff("0525000002", "support");
  verification = await ctx.staff("0525000003", "verification");
  provider = await ctx.verifiedProvider("0565000001");
});
afterAll(async () => {
  await ctx.close();
});

describe("التنبيه والقائمة", () => {
  it("بعد ساعتين دوام بدون عرض: خدمة العملاء تنبلّغ مرة وحدة، وموظف التوثيق لا", async () => {
    const late = (await call("POST", "/v1/requests", factory.token, { ...validRequest, details: "طلب ما جاه أحد للحين" })).json().request.id as string;
    const answered = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id as string;
    expect((await call("POST", `/v1/provider/requests/${answered}/offers`, provider.token, { priceHalalas: 50_000, durationHours: 4 })).statusCode).toBe(201);

    ctx.clock.advance(119 * 60_000);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(await lateNotes(support.userId)).toHaveLength(0);

    ctx.clock.advance(2 * 60_000);
    const res = await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(res.lateAlerted).toBe(1);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(await lateNotes(support.userId)).toHaveLength(1);
    expect(await lateNotes(verification.userId)).toHaveLength(0);

    const list = await call("GET", "/v1/admin/late-requests", support.token);
    expect(list.statusCode).toBe(200);
    expect(list.json().requests.map((r: { id: string }) => r.id)).toEqual([late]);
    expect(list.json().requests[0]).toMatchObject({ factoryName: "مصنع ينتظر" });
    expect((await call("GET", "/v1/admin/late-requests", verification.token)).statusCode).toBe(403);

    // أول عرض يوصل: يطلع من القائمة.
    expect((await call("POST", `/v1/provider/requests/${late}/offers`, provider.token, { priceHalalas: 50_000, durationHours: 4 })).statusCode).toBe(201);
    expect((await call("GET", "/v1/admin/late-requests", support.token)).json().requests).toHaveLength(0);
  });

  it("صفر في الإعداد يقفل التنبيه", async () => {
    await ctx.db.query("INSERT INTO settings (key, value) VALUES ('firstOfferAlertMinutes', '0') ON CONFLICT (key) DO UPDATE SET value='0'");
    await call("POST", "/v1/requests", factory.token, validRequest);
    ctx.clock.advance(24 * 3600_000);
    expect((await runScheduledJobs(ctx.db, ctx.clock.now)).lateAlerted).toBe(0);
  });
});
