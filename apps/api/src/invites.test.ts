// روابط الدعوة (القرار ٦٦): الإنشاء والصلاحيات، والفتح، وربط الحساب الجديد بالرابط، والأرقام لكل مصدر.
import { normalizeSaudiMobile } from "@mazood/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateInviteCode } from "./invites.ts";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let owner: string;
let support: string;

const call = (method: "GET" | "POST" | "PUT", url: string, token?: string, payload?: object) =>
  ctx.app.inject({ method, url, ...(token ? { headers: auth(token) } : {}), ...(payload ? { payload } : {}) });

/** دخول رقم جديد عن طريق رابط دعوة. */
async function signInWithInvite(phone: string, invite: string, as?: "factory" | "provider") {
  await call("POST", "/v1/auth/otp/request", undefined, { phone });
  const code = ctx.codes.get(normalizeSaudiMobile(phone)!)!;
  const r = await call("POST", "/v1/auth/otp/verify", undefined, { phone, code, invite, ...(as ? { as } : {}) });
  expect(r.statusCode).toBe(200);
  return r.json() as { token: string; user: { id: string; role: string } };
}

beforeAll(async () => {
  ctx = await createTestCtx();
  owner = (await ctx.staff("0500000201", "owner")).token;
  support = (await ctx.staff("0500000202", "support")).token;
});
afterAll(async () => {
  await ctx.close();
});

describe("الرمز", () => {
  it("عشوائي وبالشكل المسموح", () => {
    const a = generateInviteCode();
    expect(a).toMatch(/^[A-Za-z0-9]{10}$/);
    expect(new Set(Array.from({ length: 200 }, () => generateInviteCode())).size).toBe(200);
  });
});

describe("روابط الإدارة", () => {
  it("المالك ينشئ رابط، وخدمة العملاء ما تقدر", async () => {
    expect((await call("POST", "/v1/admin/invites", support, { kind: "customer", source: "الشريك، الموجة ١" })).statusCode).toBe(403);
    expect((await call("GET", "/v1/admin/invites", support)).statusCode).toBe(403);
    const r = await call("POST", "/v1/admin/invites", owner, { kind: "customer", source: "الشريك، الموجة ١" });
    expect(r.statusCode).toBe(201);
    expect(r.json().invite).toMatchObject({ kind: "customer", source: "الشريك، الموجة ١", counts: { opens: 0, signups: 0, activated: 0 } });
  });

  it("المصدر ما يقبل رقم جوال أو إيميل (الأرقام تبقى عند الشريك)", async () => {
    for (const source of ["أبو محمد 0501234567", "owner@example.com"]) {
      expect((await call("POST", "/v1/admin/invites", owner, { kind: "customer", source })).statusCode).toBe(400);
    }
  });
});

describe("العميل من الرابط", () => {
  let code: string;
  let linkId: string;

  beforeAll(async () => {
    const r = (await call("POST", "/v1/admin/invites", owner, { kind: "customer", source: "اختبار العملاء" })).json();
    code = r.invite.code;
    linkId = r.invite.id;
  });

  it("الفتح يرجّع النوع ويزيد العدّاد، والرمز الغلط 404", async () => {
    const r = await call("POST", `/v1/invites/${code}/open`);
    expect(r.statusCode).toBe(200);
    expect(r.json().invite).toEqual({ kind: "customer", fromFactory: null });
    expect((await call("POST", "/v1/invites/doesnotexist1/open")).statusCode).toBe(404);
    expect((await call("POST", "/v1/invites/bad!code/open")).statusCode).toBe(404);
  });

  it("الحساب الجديد ينحسب للرابط، ورفع أول طلب يحسبه «بدأ»", async () => {
    const s = await signInWithInvite("0500000211", code);
    expect(s.user.role).toBe("factory");
    let list = (await call("GET", "/v1/admin/invites", owner)).json();
    let mine = list.invites.find((i: { id: string }) => i.id === linkId);
    expect(mine.counts).toEqual({ opens: 1, signups: 1, activated: 0 });

    // يكمّل بياناته ويرفع طلب.
    expect(
      (await call("PUT", "/v1/factory", s.token, { kind: "business", name: "مصنع الدعوة", commercialRegister: "1010101010", vatNumber: "300000000000003" }))
        .statusCode,
    ).toBe(200);
    expect((await call("POST", "/v1/requests", s.token, validRequest)).statusCode).toBe(201);
    list = (await call("GET", "/v1/admin/invites", owner)).json();
    mine = list.invites.find((i: { id: string }) => i.id === linkId);
    expect(mine.counts).toEqual({ opens: 1, signups: 1, activated: 1 });
    const src = list.sources.find((x: { source: string }) => x.source === "اختبار العملاء");
    expect(src).toMatchObject({ kind: "customer", links: 1, signups: 1, activated: 1 });
  });

  it("الحساب الموجود ما يتغيّر لو دخل من رابط", async () => {
    const existing = await ctx.signIn("0500000212");
    ctx.clock.advance(61_000); // فاصل الرمز
    await signInWithInvite("0500000212", code);
    const rows = await ctx.db.query<{ invite_link_id: string | null }>("SELECT invite_link_id FROM users WHERE id = $1", [existing.userId]);
    expect(rows[0].invite_link_id).toBeNull();
  });

  it("الرابط الموقوف ما ينفتح وما ينحسب، والدخول يمشي عادي", async () => {
    expect((await call("POST", `/v1/admin/invites/${linkId}/revoke`, owner)).statusCode).toBe(200);
    expect((await call("POST", `/v1/invites/${code}/open`)).statusCode).toBe(404);
    const s = await signInWithInvite("0500000213", code);
    const rows = await ctx.db.query<{ invite_link_id: string | null }>("SELECT invite_link_id FROM users WHERE id = $1", [s.user.id]);
    expect(rows[0].invite_link_id).toBeNull();
    // اللي سجّلوا قبل يبقون محسوبين.
    const mine = (await call("GET", "/v1/admin/invites", owner)).json().invites.find((i: { id: string }) => i.id === linkId);
    expect(mine.counts.signups).toBe(1);
    expect(mine.revokedAt).not.toBeNull();
  });
});

describe("«ادعُ مزوّدك» من المصنع", () => {
  it("المدير ياخذ رابط واحد ثابت، والمزوّد يسجّل منه كمزوّد ويمر على التوثيق عادي", async () => {
    const f = await ctx.factory("0500000221", "مصنع يدعو مزوّده");
    const r1 = await call("GET", "/v1/factory/provider-invite", f.token);
    expect(r1.statusCode).toBe(200);
    const r2 = (await call("GET", "/v1/factory/provider-invite", f.token)).json();
    expect(r2.invite.code).toBe(r1.json().invite.code);
    const code = r2.invite.code as string;

    const open = (await call("POST", `/v1/invites/${code}/open`)).json();
    expect(open.invite).toEqual({ kind: "provider", fromFactory: "مصنع يدعو مزوّده" });

    // حتى لو التطبيق أرسل as=factory، الرابط يحدد النوع.
    const p = await signInWithInvite("0500000222", code, "factory");
    expect(p.user.role).toBe("provider");
    // ما فيه استثناء من التوثيق: ما يشوف الطلبات المتاحة قبل التوثيق.
    expect((await call("GET", "/v1/provider/requests", p.token)).statusCode).toBe(403);

    const after = (await call("GET", "/v1/factory/provider-invite", f.token)).json();
    expect(after.invite.counts).toEqual({ opens: 1, signups: 1, activated: 0 });
  });

  it("موظف المصنع (مو المدير) ما ياخذ الرابط، والمزوّد ما يوصله", async () => {
    const f = await ctx.factory("0500000231", "مصنع ثاني");
    const add = await call("POST", "/v1/factory/members", f.token, { phone: "0500000232", role: "member" });
    expect(add.statusCode).toBe(201);
    const member = await ctx.signIn("0500000232");
    expect((await call("GET", "/v1/factory/provider-invite", member.token)).statusCode).toBe(403);
    const prov = await ctx.signIn("0500000233", "provider");
    expect((await call("GET", "/v1/factory/provider-invite", prov.token)).statusCode).toBe(403);
  });

  it("الإدارة تشوف روابط المصانع باسم المصنع تحت مصدر واحد", async () => {
    const list = (await call("GET", "/v1/admin/invites", owner)).json();
    const fromFactories = list.invites.filter((i: { fromFactory: string | null }) => i.fromFactory);
    expect(fromFactories.length).toBeGreaterThanOrEqual(1);
    const src = list.sources.find((x: { kind: string; source: string }) => x.kind === "provider" && x.source === "دعوة من عميل");
    expect(src.signups).toBeGreaterThanOrEqual(1);
  });
});

describe("السجل", () => {
  it("الإنشاء والإيقاف والتسجيل من رابط تنكتب في سجل الإجراءات", async () => {
    const rows = await ctx.db.query<{ action: string }>("SELECT DISTINCT action FROM audit_log WHERE action LIKE 'invite.%'");
    expect(rows.map((r) => r.action).sort()).toEqual(["invite.create", "invite.revoke", "invite.signup"]);
  });
});
