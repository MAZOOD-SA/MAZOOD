// صور مع الطلب (القرار ٦٢): الرفع، والحد، والقفل بعد القبول، ومين يشوف، وتنظيف الموقع.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUEST_PHOTOS_MAX } from "@mazood/shared";
import { auth, createTestCtx, multipart, PDF, PNG, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let factory: { token: string };
let otherFactory: { token: string };
let p: { token: string; userId: string };
let cleaner: { token: string };
let support: { token: string; userId: string };
let verifier: { token: string; userId: string };

const call = (method: "GET" | "POST", url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });

const newRequest = async (f = factory) => (await call("POST", "/v1/requests", f.token, validRequest)).json().request.id as string;

function upload(id: string, bytes = PNG, token = factory.token) {
  const m = multipart({}, { bytes, name: "photo.png", type: "image/png" });
  return ctx.app.inject({ method: "POST", url: `/v1/requests/${id}/photos`, headers: { ...auth(token), ...m.headers }, payload: m.payload });
}

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0526000001");
  otherFactory = await ctx.factory("0526000002");
  p = await ctx.verifiedProvider("0566000001");
  cleaner = await ctx.verifiedProvider("0566000002", ["cleaning"]);
  support = await ctx.staff("0506600001", "support");
  verifier = await ctx.staff("0506600002", "verification");
});
afterAll(async () => {
  await ctx.close();
});

describe("صور الطلب", () => {
  it("العميل يرفع صورة، والموقع المخفي ينشال قبل الحفظ، والمزوّد اللي يشوف الطلب يفتحها برابط مؤقت", async () => {
    const id = await newRequest();
    const up = await upload(id);
    expect(up.statusCode).toBe(201);
    const photos = up.json().photos as { id: string; link: { path: string } }[];
    expect(photos).toHaveLength(1);

    // المحفوظ ما فيه مقطع النص اللي فيه الموقع.
    const open = await ctx.app.inject({ method: "GET", url: photos[0].link.path });
    expect(open.statusCode).toBe(200);
    expect(open.headers["content-type"]).toBe("image/png");
    expect(open.headers["cache-control"]).toContain("no-store");
    expect(open.rawPayload.toString("latin1")).not.toContain("Sudair");
    expect(open.rawPayload.toString("latin1")).not.toContain("tEXt");

    // مزوّد النقل يشوف الطلب في قائمته ومعه عدد الصور، وفي التفاصيل روابط باسمه.
    const list = (await call("GET", "/v1/provider/requests", p.token)).json().requests as { id: string; photoCount: number }[];
    expect(list.find((r) => r.id === id)?.photoCount).toBe(1);
    const detail = (await call("GET", `/v1/provider/requests/${id}`, p.token)).json().request;
    expect(detail.photos).toHaveLength(1);
    expect((await ctx.app.inject({ method: "GET", url: detail.photos[0].link.path })).statusCode).toBe(200);
  });

  it("مزوّد قسم ثاني ما يفتحها حتى لو أخذ الرابط، والرابط ينتهي بعد ٥ دقايق، والتوقيع ما ينزوّر", async () => {
    const id = await newRequest();
    const photo = (await upload(id)).json().photos[0] as { link: { path: string } };
    // مزوّد النظافة ما يشوف طلب النقل: الرابط الموقّع باسمه (لو انصنع) ما يفتح.
    expect((await call("GET", `/v1/provider/requests/${id}`, cleaner.token)).statusCode).toBe(404);
    const forged = photo.link.path.replace(/by=[^&]+/, `by=${p.userId}`);
    expect((await ctx.app.inject({ method: "GET", url: forged })).statusCode).toBe(403);
    ctx.clock.advance(6 * 60_000);
    expect((await ctx.app.inject({ method: "GET", url: photo.link.path })).statusCode).toBe(403);
    ctx.clock.advance(-6 * 60_000);
  });

  it("منشأة ثانية ما ترفع ولا تحذف على طلب غيرها", async () => {
    const id = await newRequest();
    expect((await upload(id, PNG, otherFactory.token)).statusCode).toBe(404);
    const photoId = (await upload(id)).json().photos[0].id as string;
    expect((await call("POST", `/v1/requests/${id}/photos/${photoId}/remove`, otherFactory.token)).statusCode).toBe(404);
  });

  it("صورة بس (PDF ينرفض، وPNG مكسور ينرفض)، وحتى الحد (REQUEST_PHOTOS_MAX)", async () => {
    const id = await newRequest();
    expect((await upload(id, PDF)).statusCode).toBe(415);
    expect((await upload(id, PNG.subarray(0, 20))).statusCode).toBe(415);
    for (let i = 0; i < REQUEST_PHOTOS_MAX; i++) expect((await upload(id)).statusCode).toBe(201);
    const fourth = await upload(id);
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json().error.code).toBe("photos_limit");
  });

  it("الحذف يشيل الصورة من القاعدة ومن التخزين، والرابط القديم يوقف", async () => {
    const id = await newRequest();
    const photo = (await upload(id)).json().photos[0] as { id: string; link: { path: string } };
    const [{ storage_key }] = await ctx.db.query<{ storage_key: string }>("SELECT storage_key FROM request_photos WHERE id=$1", [photo.id]);
    expect(await ctx.storage.get(storage_key)).not.toBeNull();
    const removed = await call("POST", `/v1/requests/${id}/photos/${photo.id}/remove`, factory.token);
    expect(removed.statusCode).toBe(200);
    expect(removed.json().photos).toHaveLength(0);
    expect((await ctx.app.inject({ method: "GET", url: photo.link.path })).statusCode).toBe(403);
    expect(await ctx.db.query("SELECT 1 FROM request_photos WHERE storage_key=$1", [storage_key])).toHaveLength(0);
    expect(await ctx.storage.get(storage_key)).toBeNull();
    // سجل الإجراءات فيه الإضافة والحذف.
    const log = await ctx.db.query<{ action: string }>("SELECT action FROM audit_log WHERE entity='request' AND entity_id=$1 ORDER BY id", [id]);
    expect(log.map((r) => r.action)).toEqual(expect.arrayContaining(["request.photo_added", "request.photo_removed"]));
  });

  it("بعد قبول عرض: الصور تنقفل، والمزوّد المنفّذ يشوفها في شغله", async () => {
    const id = await newRequest();
    const photoId = (await upload(id)).json().photos[0].id as string;
    const offerId = (await call("POST", `/v1/provider/requests/${id}/offers`, p.token, { priceHalalas: 50_000, durationHours: 4 })).json().offer.id as string;
    const acc = await call("POST", `/v1/requests/${id}/offers/${offerId}/accept`, factory.token);
    expect(acc.statusCode).toBe(200);
    expect((await upload(id)).json().error.code).toBe("photo_not_allowed");
    expect((await call("POST", `/v1/requests/${id}/photos/${photoId}/remove`, factory.token)).json().error.code).toBe("photo_not_allowed");

    const job = (await call("GET", `/v1/provider/jobs/${acc.json().order.id}`, p.token)).json().job;
    expect(job.photos).toHaveLength(1);
    expect((await ctx.app.inject({ method: "GET", url: job.photos[0].link.path })).statusCode).toBe(200);
  });

  it("الإدارة: صور الطلب والتنفيذ تطلع في البلاغ بس، لموظف عنده صلاحية البلاغات، وكل فتح ينسجل", async () => {
    const id = await newRequest();
    await upload(id);
    const offerId = (await call("POST", `/v1/provider/requests/${id}/offers`, p.token, { priceHalalas: 70_000, durationHours: 3 })).json().offer.id as string;
    const orderId = (await call("POST", `/v1/requests/${id}/offers/${offerId}/accept`, factory.token)).json().order.id as string;
    // رابط موقّع باسم موظف الدعم قبل البلاغ: ما يفتح.
    const { signRequestPhotoLink } = await import("./files.ts");
    const [{ id: photoId }] = await ctx.db.query<{ id: string }>("SELECT id FROM request_photos WHERE request_id=$1", [id]);
    const early = signRequestPhotoLink(ctx.config.authSecret, photoId, support.userId, ctx.clock.now);
    expect((await ctx.app.inject({ method: "GET", url: early.path })).statusCode).toBe(403);

    await call("POST", `/v1/provider/jobs/${orderId}/start`, p.token);
    await call("POST", `/v1/provider/jobs/${orderId}/deliver`, p.token);
    expect((await call("POST", `/v1/requests/${id}/dispute`, factory.token, { reason: "quality", details: "الشغل ما طابق الصور" })).statusCode).toBe(201);
    const [{ id: disputeId }] = await ctx.db.query<{ id: string }>("SELECT id FROM disputes WHERE request_id=$1", [id]);

    const detail = (await call("GET", `/v1/admin/disputes/${disputeId}`, support.token)).json();
    expect(detail.requestPhotos).toHaveLength(1);
    expect(Array.isArray(detail.executionPhotos)).toBe(true);
    expect((await ctx.app.inject({ method: "GET", url: detail.requestPhotos[0].link.path })).statusCode).toBe(200);
    const log = await ctx.db.query<{ action: string }>("SELECT action FROM audit_log WHERE entity='request' AND entity_id=$1", [id]);
    expect(log.map((r) => r.action)).toContain("dispute.request_photo_viewed");

    // موظف التوثيق ما عنده صلاحية البلاغات: ما يشوف البلاغ ولا يفتح الصورة.
    expect((await call("GET", `/v1/admin/disputes/${disputeId}`, verifier.token)).statusCode).toBe(403);
    const other = signRequestPhotoLink(ctx.config.authSecret, photoId, verifier.userId, ctx.clock.now);
    expect((await ctx.app.inject({ method: "GET", url: other.path })).statusCode).toBe(403);
  });
});
