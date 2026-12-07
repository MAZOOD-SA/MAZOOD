// اشتراطات الطلب (القرار ٧٤): الطلب يوصل بس للمزوّد اللي مستنداته المقبولة والسارية تغطي كل اشتراط.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runScheduledJobs } from "./jobs.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let factory: { token: string; factoryId: string };
let plain: { token: string; providerId: string };
let insured: { token: string; providerId: string };
let full: { token: string; providerId: string };
let support: { token: string; userId: string };
let verifier: { token: string; userId: string };

const call = (method: "GET" | "POST", url: string, token: string, payload?: unknown) =>
  ctx.app.inject({ method, url, headers: auth(token), payload: payload as never });
const post = (requirements?: string[], extra: Record<string, unknown> = {}) =>
  call("POST", "/v1/requests", factory.token, { ...validRequest, ...(requirements ? { requirements } : {}), ...extra });
const seen = async (token: string, id: string) => (await call("GET", "/v1/provider/requests", token)).json().requests.some((r: { id: string }) => r.id === id);
const offer = { priceHalalas: 50_000, durationHours: 4 };

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0526000001", "مصنع الاشتراطات");
  plain = await ctx.verifiedProvider("0566000001");
  insured = await ctx.verifiedProvider("0566000002", ["transport"], ["cargo_insurance"]);
  full = await ctx.verifiedProvider("0566000003", ["transport"], ["cargo_insurance", "flatbed_registration", "heavy_driver_license"]);
  support = await ctx.staff("0526000009", "support");
  verifier = await ctx.staff("0526000008", "verification");
});
afterAll(async () => {
  await ctx.close();
});

describe("إنشاء طلب باشتراطات", () => {
  it("بدون اشتراطات: يوصل للكل، وreach يعدّ كل المزوّدين الثلاثة", async () => {
    const r = await post();
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ reach: 3, uncovered: false });
    expect(r.json().request.requirements).toEqual([]);
    for (const p of [plain, insured, full]) expect(await seen(p.token, r.json().request.id)).toBe(true);
  });

  it("اشتراط واحد: يوصل بس لمن مستنده يغطيه، والعدد حقيقي", async () => {
    const r = await post(["cargo_insurance"]);
    expect(r.json()).toMatchObject({ reach: 2, uncovered: false });
    const id = r.json().request.id as string;
    expect(await seen(plain.token, id)).toBe(false);
    expect(await seen(insured.token, id)).toBe(true);
    expect(await seen(full.token, id)).toBe(true);
  });

  it("كل الاشتراطات لازم تتغطى: واحد ناقص = ما يشوف الطلب", async () => {
    const r = await post(["cargo_insurance", "flatbed_truck", "heavy_driver"]);
    expect(r.json().reach).toBe(1);
    const id = r.json().request.id as string;
    expect(await seen(insured.token, id)).toBe(false);
    expect(await seen(full.token, id)).toBe(true);
  });

  it("المزوّد اللي ما يغطي: الطلب «غير موجود» لو فتحه بالرابط، وما يقدر يرسل عرض", async () => {
    const id = (await post(["flatbed_truck"])).json().request.id as string;
    expect((await call("GET", `/v1/provider/requests/${id}`, plain.token)).statusCode).toBe(404);
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, plain.token, offer)).statusCode).toBe(404);
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, insured.token, offer)).statusCode).toBe(404);
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, full.token, offer)).statusCode).toBe(201);
  });

  it("اشتراط مو من قائمة القسم، أو مكرر، أو في قسم ما عنده اشتراطات: رفض", async () => {
    for (const requirements of [["gold_plated"], ["cargo_insurance", "cargo_insurance"], ["flatbed_truck", "cargo_insurance", "heavy_driver", "a", "b", "c"]]) {
      const r = await post(requirements);
      expect(r.statusCode).toBe(400);
    }
    const cleaning = await post(["cargo_insurance"], { category: "cleaning", typeId: "tools" });
    expect(cleaning.statusCode).toBe(400);
  });
});

describe("طلب ما يغطيه أحد", () => {
  it("يتسجّل مع uncovered وينبَّه الفريق فورًا مرة وحدة، وتفاصيل الطلب تقول نفس الشي", async () => {
    // مصنع ثاني ومدينة وحدة: ما فيه مزوّد بكل المستندات إلا full، فنوقفه عن الأقسام بإيقاف مؤقت.
    await ctx.db.query("UPDATE providers SET status='suspended' WHERE id=$1", [full.providerId]);
    const before = await ctx.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND event='request_uncovered'", [support.userId]);
    const r = await post(["heavy_driver"], { details: "طلب باشتراط ما يغطيه أحد" });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ reach: 0, uncovered: true });
    const id = r.json().request.id as string;
    const notes = await ctx.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND event='request_uncovered'", [support.userId]);
    expect(notes.length - before.length).toBe(1);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect((await ctx.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND event='request_uncovered'", [support.userId])).length).toBe(notes.length);
    const d = (await call("GET", `/v1/requests/${id}`, factory.token)).json();
    expect(d).toMatchObject({ reach: 0, uncovered: true });
    expect(d.request.requirements).toEqual(["heavy_driver"]);
    await ctx.db.query("UPDATE providers SET status='verified' WHERE id=$1", [full.providerId]);
    // رجع مزوّد يغطيه: البطاقة تختفي بدون ما يتغيّر الطلب.
    expect((await call("GET", `/v1/requests/${id}`, factory.token)).json()).toMatchObject({ reach: 1, uncovered: false });
  });
});

describe("المستند ينتهي أو يُرفض بعد الإرسال", () => {
  it("المستند المنتهي يخفي الطلبات الجديدة، لكن العرض اللي انرسل يبقى والطلب يظل ظاهر لصاحبه", async () => {
    const id = (await post(["cargo_insurance"], { details: "طلب يتأكد من بقاء العرض" })).json().request.id as string;
    const o = await call("POST", `/v1/provider/requests/${id}/offers`, insured.token, offer);
    expect(o.statusCode).toBe(201);
    await ctx.db.query("UPDATE provider_documents SET expires_on='2020-01-01' WHERE provider_id=$1 AND doc_type='cargo_insurance'", [insured.providerId]);
    // المزوّد لسا موثّق (المستند اختياري)، بس ما يشوف الطلبات الجديدة بالاشتراط.
    const fresh = (await post(["cargo_insurance"], { details: "طلب جديد بعد الانتهاء" })).json().request.id as string;
    expect(await seen(insured.token, fresh)).toBe(false);
    expect(await seen(insured.token, id)).toBe(true);
    const view = (await call("GET", `/v1/requests/${id}`, factory.token)).json();
    const active = view.offers.filter((x: { status: string }) => x.status === "active");
    expect(active).toHaveLength(1);
    // القرار ٧٥: العميل يشوف إن شهادة المزوّد انتهت قبل ما يقبل.
    expect(active[0].lapsedRequirements).toEqual(["cargo_insurance"]);
  });

  it("مستند اختياري منتهي ما يلغي توثيق المزوّد", async () => {
    const me = (await call("GET", "/v1/provider/me", insured.token)).json().provider;
    expect(me.verified).toBe(true);
    expect(me.optionalDocuments.map((d: { docType: string }) => d.docType)).toEqual(["flatbed_registration", "cargo_insurance", "heavy_driver_license"]);
    expect(me.documents.map((d: { docType: string }) => d.docType)).not.toContain("cargo_insurance");
  });
});

describe("الطلب المباشر", () => {
  it("المزوّد المختار لازم يغطي نفس الاشتراطات: رفض عند الإنشاء لو ما يغطي", async () => {
    // plain يصير «مزوّد العميل» بعد ما يتنفّذ عنده طلب.
    const first = (await post(undefined, { details: "طلب سابق للتعامل مع المزوّد" })).json().request.id as string;
    const o = (await call("POST", `/v1/provider/requests/${first}/offers`, plain.token, offer)).json().offer.id as string;
    expect((await call("POST", `/v1/requests/${first}/offers/${o}/accept`, factory.token)).statusCode).toBe(200);

    const bad = await post(["flatbed_truck"], { directProviderId: plain.providerId });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe("direct_provider_requirements");
    const ok = await post(undefined, { directProviderId: plain.providerId, details: "طلب مباشر بدون اشتراطات" });
    expect(ok.statusCode).toBe(201);
    // القرار ٧٥: وهو عند المختار، صفحة الطلب تعدّ مزوّد واحد (مو كل مزوّدي المدينة) وما تقول «ما فيه مزوّد يغطي».
    const view = (await call("GET", `/v1/requests/${ok.json().request.id}`, factory.token)).json();
    expect(view).toMatchObject({ reach: 1, uncovered: false });
  });
});

describe("قبول شهادة اختيارية (القرار ٧٥)", () => {
  const pendingDoc = async (providerId: string, docType: string) => {
    const [d] = await ctx.db.query<{ id: string }>(
      `INSERT INTO provider_documents (provider_id, doc_type, storage_key, mime_type, size_bytes, expires_on, status)
       VALUES ($1,$2,gen_random_uuid()::text,'application/pdf',10,'2030-06-01','pending') RETURNING id`,
      [providerId, docType],
    );
    return d.id;
  };
  const approve = async (docId: string, docType: string) => {
    const checklists = (await call("GET", `/v1/admin/providers/${plain.providerId}`, verifier.token)).json().checklists;
    const checklist = (checklists[docType] as { id: string }[]).map((i) => i.id);
    return call("POST", `/v1/admin/documents/${docId}/review`, verifier.token, { decision: "approve", checklist });
  };
  const certNotes = async () => {
    const [u] = await ctx.db.query<{ user_id: string }>("SELECT user_id FROM providers WHERE id=$1", [plain.providerId]);
    return (await ctx.db.query("SELECT 1 FROM notifications WHERE user_id=$1 AND event='certificate_approved'", [u.user_id])).length;
  };

  it("ينبَّه المزوّد مرة وحدة لما تنقبل شهادة اختيارية، وما ينبَّه على المستندات المطلوبة", async () => {
    expect(await certNotes()).toBe(0);
    expect((await approve(await pendingDoc(plain.providerId, "transport_license"), "transport_license")).statusCode).toBe(200);
    expect(await certNotes()).toBe(0);
    expect((await approve(await pendingDoc(plain.providerId, "heavy_driver_license"), "heavy_driver_license")).statusCode).toBe(200);
    expect(await certNotes()).toBe(1);
  });
});
