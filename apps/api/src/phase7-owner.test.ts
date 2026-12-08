// المرحلة ٧ (القرار ٧٨): لوحة المالك و«بانتظار قرارك».
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comparisonWindows, periodTotals, riyadhMonthStart } from "./owner.ts";
import { serviceStats } from "./routes/platform-admin.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let owner: { token: string; userId: string };
let gm: { token: string; userId: string };
let finance: { token: string; userId: string };
let factory: { token: string; factoryId: string };
let provider: { token: string; providerId: string };

type Method = "GET" | "POST" | "PUT";
const call = (method: Method, url: string, token: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: auth(token), ...(payload ? { payload } : {}) });
const notes = (userId: string, event: string) => ctx.db.query("SELECT data FROM notifications WHERE user_id=$1 AND event=$2", [userId, event]);
const commission = async () => (await call("GET", "/v1/admin/settings", owner.token)).json().settings.market.commissionBps as number;
const offer = { priceHalalas: 245_000, durationHours: 24, note: "السطحة جاهزة بكرة الصبح" };

beforeAll(async () => {
  ctx = await createTestCtx();
  // الاثنين ٧ ديسمبر، ١٠ الصبح بالرياض.
  ctx.clock.now = new Date("2026-12-07T07:00:00Z");
  owner = await ctx.staff("0527000001", "owner");
  gm = await ctx.staff("0527000002", "general_manager");
  finance = await ctx.staff("0527000003", "finance");
  factory = await ctx.factory("0527000004");
  provider = await ctx.verifiedProvider("0567000001");
});
afterAll(async () => {
  await ctx.close();
});

describe("الصلاحية", () => {
  it("لوحة المالك للمالك بس", async () => {
    expect((await call("GET", "/v1/admin/owner", owner.token)).statusCode).toBe(200);
    expect((await call("GET", "/v1/admin/owner", gm.token)).statusCode).toBe(403);
    expect((await call("GET", "/v1/admin/owner", finance.token)).statusCode).toBe(403);
    expect((await call("GET", "/v1/admin/owner", factory.token)).statusCode).toBe(403);
  });

  it("مقفولة: ما تنعطى لأحد من شاشة الصلاحيات", async () => {
    const r = await call("PUT", "/v1/admin/permissions", owner.token, { rolePermissions: { "owner.dashboard": ["owner", "general_manager"] } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe("permission_locked");
  });
});

describe("بانتظار قرارك: اقتراح العمولة", () => {
  let firstId: string;
  let secondId: string;

  it("المدير العام يقترح، والمالك ينبلّغ ويشوفه فوق اللوحة", async () => {
    const r = await call("POST", "/v1/admin/approvals/commission", gm.token, { commissionBps: 250, reason: "نغطي تكلفة الرسائل النصية" });
    expect(r.statusCode).toBe(201);
    firstId = r.json().approval.id;
    expect(r.json().approval.payload).toEqual({ fromBps: 0, toBps: 250 });
    expect(await notes(owner.userId, "owner_approval_needed")).toHaveLength(1);
    const dash = (await call("GET", "/v1/admin/owner", owner.token)).json();
    expect(dash.pending.map((a: { id: string }) => a.id)).toEqual([firstId]);
    // الاقتراح ما يغيّر العمولة.
    expect(await commission()).toBe(0);
  });

  it("الاقتراح الجديد يسحب القديم: واحد بس ينتظر", async () => {
    const r = await call("POST", "/v1/admin/approvals/commission", gm.token, { commissionBps: 200, reason: "بعد مراجعة الأرقام: ٢٪ أنسب" });
    expect(r.statusCode).toBe(201);
    secondId = r.json().approval.id;
    const dash = (await call("GET", "/v1/admin/owner", owner.token)).json();
    expect(dash.pending.map((a: { id: string }) => a.id)).toEqual([secondId]);
    const [old] = await ctx.db.query<{ status: string }>("SELECT status FROM owner_approvals WHERE id=$1", [firstId]);
    expect(old.status).toBe("withdrawn");
  });

  it("ما يُقبل: بدون سبب، أو نفس النسبة، أو من المالك نفسه، أو من غير المدير العام", async () => {
    expect((await call("POST", "/v1/admin/approvals/commission", gm.token, { commissionBps: 300, reason: "" })).statusCode).toBe(400);
    expect((await call("POST", "/v1/admin/approvals/commission", gm.token, { commissionBps: 0, reason: "بدون تغيير" })).json().error.code).toBe(
      "commission_unchanged",
    );
    expect((await call("POST", "/v1/admin/approvals/commission", owner.token, { commissionBps: 300, reason: "أغيّرها بنفسي" })).json().error.code).toBe(
      "owner_sets_directly",
    );
    expect((await call("POST", "/v1/admin/approvals/commission", finance.token, { commissionBps: 300, reason: "اقتراح المالية" })).statusCode).toBe(403);
  });

  it("المدير العام ما يقرر", async () => {
    expect((await call("POST", `/v1/admin/owner/approvals/${secondId}/decide`, gm.token, { decision: "approve" })).statusCode).toBe(403);
  });

  it("الرفض لازم معه سبب، ويوصل للي اقترح، والعمولة ما تتغيّر", async () => {
    expect((await call("POST", `/v1/admin/owner/approvals/${secondId}/decide`, owner.token, { decision: "reject" })).statusCode).toBe(400);
    const r = await call("POST", `/v1/admin/owner/approvals/${secondId}/decide`, owner.token, { decision: "reject", reason: "ننتظر نهاية التجربة" });
    expect(r.statusCode).toBe(200);
    expect(r.json().approval.status).toBe("rejected");
    expect(await commission()).toBe(0);
    expect(await notes(gm.userId, "owner_decided")).toHaveLength(1);
    // المدير العام يشوف الرد في الإعدادات.
    const s = (await call("GET", "/v1/admin/settings", gm.token)).json();
    expect(s.commissionProposal.status).toBe("rejected");
    expect(s.commissionProposal.decisionNote).toBe("ننتظر نهاية التجربة");
    // القرار ما يتكرر.
    expect((await call("POST", `/v1/admin/owner/approvals/${secondId}/decide`, owner.token, { decision: "approve" })).statusCode).toBe(409);
  });

  it("الموافقة تغيّر العمولة فعلًا، وتنكتب في السجل", async () => {
    const id = (await call("POST", "/v1/admin/approvals/commission", gm.token, { commissionBps: 150, reason: "اتفقنا في الاجتماع على ١٫٥٪" })).json().approval
      .id;
    const r = await call("POST", `/v1/admin/owner/approvals/${id}/decide`, owner.token, { decision: "approve" });
    expect(r.json().approval.status).toBe("approved");
    expect(await commission()).toBe(150);
    const log = await ctx.db.query<{ action: string }>("SELECT action FROM audit_log WHERE actor_id=$1 ORDER BY id", [owner.userId]);
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["settings.updated", "owner_approval.approved", "owner_approval.rejected"]));
    expect((await call("GET", "/v1/admin/owner", owner.token)).json().pending).toHaveLength(0);
  });
});

describe("حد الاسترجاع وحدود الصحة", () => {
  it("حد الاسترجاع للمالك بس", async () => {
    expect((await call("PUT", "/v1/admin/settings/refundApprovalHalalas", gm.token, { value: 50_000 })).json().error.code).toBe("owner_only");
    expect((await call("PUT", "/v1/admin/settings/refundApprovalHalalas", owner.token, { value: 50_000 })).statusCode).toBe(200);
  });

  it("المدير العام يعدّل حدود الصحة", async () => {
    const r = await call("PUT", "/v1/admin/settings/healthAlerts", gm.token, {
      value: { minOffersPerRequest: 3, maxMinutesToFirstOffer: 90, maxCancelRatePct: 10 },
    });
    expect(r.statusCode).toBe(200);
  });
});

describe("الفترات", () => {
  it("أول X يوم من الشهر مقابل أول X يوم من اللي قبله", () => {
    const w = comparisonWindows(new Date("2026-12-07T07:00:00Z"));
    expect(w.current.from.toISOString()).toBe("2026-11-30T21:00:00.000Z"); // ١ ديسمبر بالرياض
    expect(w.previous.from.toISOString()).toBe("2026-10-31T21:00:00.000Z"); // ١ نوفمبر بالرياض
    expect(w.previous.to.toISOString()).toBe("2026-11-07T07:00:00.000Z");
  });

  it("آخر الشهر: المقارنة ما تعدّي الشهر اللي قبل", () => {
    const w = comparisonWindows(new Date("2027-03-31T12:00:00Z"));
    expect(w.previous.to.toISOString()).toBe(riyadhMonthStart(new Date("2027-03-31T12:00:00Z")).toISOString());
  });

  it("لشهر كامل: نفس أرقام «الأرقام» (serviceStats)", async () => {
    const id = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id;
    expect((await call("POST", `/v1/provider/requests/${id}/offers`, provider.token, offer)).statusCode).toBe(201);
    const now = ctx.clock.now;
    // بعض الأعمدة تاخذ وقتها من ساعة القاعدة (now()) مو من ساعة الاختبار: نثبّتها على وقت الاختبار.
    await ctx.db.query("UPDATE requests SET created_at=$2 WHERE id=$1", [id, new Date(now.getTime() - 3600_000)]);
    await ctx.db.query("UPDATE offers SET created_at=$2 WHERE request_id=$1", [id, new Date(now.getTime() - 1800_000)]);
    const month = (await serviceStats(ctx.db, now)).months.at(-1)!;
    const p = await periodTotals(ctx.db, riyadhMonthStart(now), riyadhMonthStart(now, 1));
    expect(p.requests).toBe(month.requests);
    expect(p.activeCustomers).toBe(month.activeCustomers);
    expect(p.activeProviders).toBe(month.activeProviders);
    expect(p.completed).toBe(month.completed);
    expect(p.completedValueHalalas).toBe(month.completedValueHalalas);
    expect(p.activeCustomers).toBe(1);
  });
});

describe("محتوى اللوحة", () => {
  it("المقارنة والنمو والصحة والفلوس والفريق", async () => {
    const d = (await call("GET", "/v1/admin/owner", owner.token)).json();
    expect(d.compare.days).toBe(7);
    expect(d.compare.items.map((i: { key: string }) => i.key)).toEqual([
      "commissionHalalas",
      "completedValueHalalas",
      "completed",
      "activeCustomers",
      "activeProviders",
    ]);
    const customers = d.compare.items.find((i: { key: string }) => i.key === "activeCustomers");
    expect(customers).toMatchObject({ current: 1, previous: 0, changePct: null });
    expect(d.growth).toHaveLength(6);
    // عرض واحد على طلب واحد: أقل من حد ٣ عروض اللي حطه المدير العام.
    expect(d.health.avgOffersPerRequest).toBe(1);
    expect(d.health.flags.avgOffersPerRequest).toBe(true);
    expect(d.demand.top[0].category).toBe("transport");
    expect(d.money).toMatchObject({ billingReady: false, subscriptionsPaidThisMonthHalalas: 0 });
    const gmRow = d.team.staff.find((s: { userId: string }) => s.userId === gm.userId);
    expect(gmRow.actionsLast7Days).toBeGreaterThan(0);
    expect(gmRow.lastLoginAt).not.toBeNull();
    // ما فيه بيانات عملاء في قسم الفريق.
    expect(Object.keys(gmRow).sort()).toEqual(["actionsLast7Days", "lastLoginAt", "name", "role", "userId"]);
  });

  it("مستند ينتظر أكثر من يوم دوام: توثيق متأخر", async () => {
    await ctx.db.query(
      `INSERT INTO provider_documents (provider_id, doc_type, storage_key, mime_type, size_bytes, expires_on, status, created_at)
       VALUES ($1,'commercial_register',gen_random_uuid()::text,'application/pdf',10,'2030-01-01','pending',$2)`,
      [provider.providerId, new Date("2026-12-04T06:00:00Z")],
    );
    const d = (await call("GET", "/v1/admin/owner", owner.token)).json();
    expect(d.team.lateVerifications).toBe(1);
  });
});
