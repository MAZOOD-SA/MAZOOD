// «اطلب من نفس المزوّد» (القرار ٦٧): مين يقدر يختاره العميل، والطلب عند المختار بس لمدة،
// وبعدها ينفتح للكل وينبلّغون، والعرض يمشي بنفس القواعد.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runScheduledJobs } from "./jobs.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let factory: { token: string; factoryId: string };
let mine: { token: string; providerId: string; userId: string };
let other: { token: string; providerId: string; userId: string };
const offer = { priceHalalas: 150_000, durationHours: 12, note: "جاهزين" };

const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });

const notes = (userId: string, requestId: string) =>
  ctx.db.query<{ event: string }>("SELECT event FROM notifications WHERE user_id=$1 AND data->'link'->>'id'=$2", [userId, requestId]);

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0523000001", "مصنع الطلب المباشر");
  mine = await ctx.verifiedProvider("0563000001");
  other = await ctx.verifiedProvider("0563000002");
  // «تعامل معه»: انقبل عرض «mine» على طلب سابق.
  const id = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id as string;
  const o = (await call("POST", `/v1/provider/requests/${id}/offers`, mine.token, offer)).json().offer.id as string;
  expect((await call("POST", `/v1/requests/${id}/offers/${o}/accept`, factory.token)).statusCode).toBe(200);
});
afterAll(async () => {
  await ctx.close();
});

describe("مزوّديني", () => {
  it("يطلع المزوّد اللي اشتغل عند العميل بس", async () => {
    const r = await call("GET", "/v1/factory/providers", factory.token);
    expect(r.statusCode).toBe(200);
    const ids = r.json().providers.map((p: { id: string }) => p.id);
    expect(ids).toEqual([mine.providerId]);
    expect(r.json().providers[0]).toMatchObject({ active: true, jobs: 1, invited: false });
  });

  it("المزوّد اللي سجّل من رابط «ادعُ مزوّدك» ينضاف للقائمة", async () => {
    const f = await ctx.factory("0523000002", "مصنع يدعو");
    const code = (await call("GET", "/v1/factory/provider-invite", f.token)).json().invite.code as string;
    const p = await ctx.verifiedProvider("0563000003");
    await ctx.db.query("UPDATE users SET invite_link_id = (SELECT id FROM invite_links WHERE code=$1) WHERE id=$2", [code, p.userId]);
    const list = (await call("GET", "/v1/factory/providers", f.token)).json().providers;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: p.providerId, invited: true, jobs: 0 });
  });

  it("المزوّد ما يقدر يشوف القائمة", async () => {
    expect((await call("GET", "/v1/factory/providers", mine.token)).statusCode).toBe(403);
  });
});

describe("الطلب المباشر", () => {
  it("ما يقبل مزوّد ما تعامل معه العميل، ولا مزوّد ما يغطي القسم", async () => {
    const r1 = await call("POST", "/v1/requests", factory.token, { ...validRequest, directProviderId: other.providerId });
    expect(r1.statusCode).toBe(400);
    expect(r1.json().error.code).toBe("direct_provider_unavailable");
    const r2 = await call("POST", "/v1/requests", factory.token, {
      ...validRequest,
      category: "cleaning",
      typeId: "tools",
      directProviderId: mine.providerId,
    });
    expect([400]).toContain(r2.statusCode);
  });

  it("يروح للمختار بس، وبعد المدة ينفتح للكل وينبلّغون", async () => {
    const r = await call("POST", "/v1/requests", factory.token, { ...validRequest, directProviderId: mine.providerId });
    expect(r.statusCode).toBe(201);
    expect(r.json().reach).toBe(1);
    const id = r.json().request.id as string;
    expect(r.json().request.directProvider).toBe("مزوّد 0001");
    expect(r.json().request.directUntil).toBeTruthy();

    // المختار يشوفه بعلامة «طلب لك»، والثاني ما يشوفه ولا يقدر يرسل عرض.
    const seen = (await call("GET", "/v1/provider/requests", mine.token)).json().requests.find((x: { id: string }) => x.id === id);
    expect(seen.forYouUntil).toBeTruthy();
    expect((await call("GET", "/v1/provider/requests", other.token)).json().requests.some((x: { id: string }) => x.id === id)).toBe(false);
    expect((await call("GET", `/v1/provider/requests/${id}`, other.token)).statusCode).toBe(404);
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, other.token, offer)).statusCode).toBe(404);
    expect((await notes(mine.userId, id)).map((n) => n.event)).toEqual(["direct_request"]);
    expect(await notes(other.userId, id)).toHaveLength(0);

    // المختار يرسل عرضه عادي.
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, mine.token, offer)).statusCode).toBe(201);

    // بعد ساعة (الافتراضي ٦٠ دقيقة): ينفتح للكل، والثاني ينبلّغ مرة وحدة.
    ctx.clock.advance(61 * 60_000);
    const res = await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(res.directOpened).toBe(1);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect((await notes(other.userId, id)).map((n) => n.event)).toEqual(["new_request"]);
    expect((await notes(mine.userId, id)).filter((n) => n.event === "new_request")).toHaveLength(0);
    const open = (await call("GET", "/v1/provider/requests", other.token)).json().requests.find((x: { id: string }) => x.id === id);
    expect(open.forYouUntil).toBeNull();
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, other.token, offer)).statusCode).toBe(201);
  });

  it("الطلب اللي انقبل قبل ما تخلص المدة ما ينبلّغ عنه أحد", async () => {
    const id = (await call("POST", "/v1/requests", factory.token, { ...validRequest, directProviderId: mine.providerId })).json().request.id as string;
    const o = (await call("POST", `/v1/provider/requests/${id}/offers`, mine.token, offer)).json().offer.id as string;
    expect((await call("POST", `/v1/requests/${id}/offers/${o}/accept`, factory.token)).statusCode).toBe(200);
    ctx.clock.advance(61 * 60_000);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(await notes(other.userId, id)).toHaveLength(0);
  });

  it("الطلب المنفّذ يرجّع رقم المزوّد عشان «اطلب منه مرة ثانية»", async () => {
    const list = (await call("GET", "/v1/requests", factory.token)).json().requests;
    const done = list.find((x: { status: string }) => x.status !== "awaiting_offers");
    const view = (await call("GET", `/v1/requests/${done.id}`, factory.token)).json();
    expect(view.order.provider.id).toBe(mine.providerId);
  });
});
