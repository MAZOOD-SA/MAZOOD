// سجل الأخطاء (القرار ٧٣): الرقم المرجعي، والتنظيف من البيانات الشخصية، والتجميع، والصلاحيات.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fingerprintOf, newRequestId, scrub } from "./error-log.ts";
import { runScheduledJobs } from "./jobs.ts";
import { auth, createTestCtx, type TestCtx } from "./test-helpers.ts";

describe("التنظيف من البيانات الشخصية", () => {
  it("يشيل الجوالات بكل صيغها", () => {
    for (const phone of ["0551234567", "966551234567", "+966 55 123 4567", "+966551234567"]) {
      expect(scrub(`فشل الإرسال إلى ${phone} اليوم`)).toBe("فشل الإرسال إلى [جوال] اليوم");
    }
  });
  it("يشيل رمز الدخول والهوية والسجل والإيميل والرموز السرية", () => {
    const out = scrub("otp 482913 id 1098765432 cr 7001234567 mail a.b@example.com Bearer abc.def token " + "x".repeat(43));
    expect(out).not.toMatch(/482913|1098765432|7001234567|example\.com|abc\.def|x{43}/);
    expect(out).toContain("[رقم]");
    expect(out).toContain("[بريد]");
    expect(out).toContain("Bearer [مخفي]");
  });
  it("يشيل الاستعلام من الروابط ويخلي المسار", () => {
    expect(scrub("GET /v1/admin/customers?q=0551234567 failed")).toBe("GET /v1/admin/customers?[مخفي] failed");
    expect(scrub("at https://mazood.sa/app.js?v=1&phone=055 x")).toBe("at https://mazood.sa/app.js?[مخفي] x");
  });
  it("ما يخرّب النص العادي", () => {
    expect(scrub("Cannot read properties of undefined (reading 'offers')")).toBe("Cannot read properties of undefined (reading 'offers')");
  });
});

describe("الرقم المرجعي والبصمة", () => {
  it("٨ حروف بدون الحروف اللي تتلخبط", () => {
    const ids = new Set(Array.from({ length: 200 }, newRequestId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });
  it("نفس الخطأ بأرقام ومعرّفات مختلفة وسطور مختلفة = نفس البصمة", () => {
    const a = fingerprintOf("server", "TypeError", "offer 12 missing for 7d0c2f4e-1111-4222-8333-444455556666", "TypeError\n    at accept (offers.ts:10:5)");
    const b = fingerprintOf("server", "TypeError", "offer 99 missing for 9a9a9a9a-1111-4222-8333-444455556666", "TypeError\n    at accept (offers.ts:42:7)");
    const c = fingerprintOf("client", "TypeError", "offer 12 missing", "TypeError\n    at accept (offers.ts:10:5)");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

let ctx: TestCtx;
let owner: { token: string };
let manager: { token: string };
let support: { token: string };
let factory: { token: string; userId: string };

beforeAll(async () => {
  ctx = await createTestCtx();
  // مسار يرمي خطأ ما توقعناه، ورسالته فيها جوال ورمز (لازم ما ينحفظون).
  ctx.app.get("/v1/test/boom", async () => {
    throw new Error("db timeout for 0551234567 code 482913");
  });
  owner = await ctx.staff("0526000001", "owner");
  manager = await ctx.staff("0526000002", "general_manager");
  support = await ctx.staff("0526000003", "support");
  factory = await ctx.factory("0526000004", "مصنع الأخطاء");
});
afterAll(async () => {
  await ctx.close();
});

const errors = (token: string, qs = "") => ctx.app.inject({ method: "GET", url: `/v1/admin/errors${qs}`, headers: auth(token) });

describe("أخطاء الخادم", () => {
  it("كل رد فيه رقم مرجعي، وما نقبل رقم من العميل", async () => {
    const res = await ctx.app.inject({ method: "GET", url: "/health", headers: { "x-request-id": "HACKED" } });
    expect(res.headers["x-request-id"]).toMatch(/^[A-Z2-9]{8}$/);
  });

  it("الخطأ يرجّع الرقم المرجعي بدون تفاصيل، وينحفظ نظيف", async () => {
    const res = await ctx.app.inject({ method: "GET", url: "/v1/test/boom", headers: auth(factory.token) });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body).toEqual({ error: { code: "internal", ref: res.headers["x-request-id"] } });
    expect(res.body).not.toContain("timeout");

    const [row] = await ctx.db.query<Record<string, string>>("SELECT * FROM error_events WHERE request_id=$1", [body.error.ref]);
    expect(row).toMatchObject({ source: "server", name: "Error", route: "GET /v1/test/boom", user_id: factory.userId, user_role: "factory" });
    expect(row.message).toBe("db timeout for [جوال] code [رقم]");
    expect(JSON.stringify(row)).not.toMatch(/0551234567|482913/);
  });

  it("أخطاء العميل المتوقعة (٤٠٤ و٤٠٠) ما تنحفظ", async () => {
    const before = (await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM error_events"))[0].n;
    await ctx.app.inject({ method: "GET", url: "/v1/nothing-here" });
    await ctx.app.inject({ method: "POST", url: "/v1/requests", headers: auth(factory.token), payload: {} });
    expect((await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM error_events"))[0].n).toBe(before);
  });
});

describe("بلاغات الشاشات", () => {
  const report = (payload: object, token?: string) =>
    ctx.app.inject({ method: "POST", url: "/v1/client-errors", payload, ...(token ? { headers: auth(token) } : {}) });

  it("قبل الدخول وبعده، والمسار بدون استعلام", async () => {
    expect((await report({ name: "TypeError", message: "x is undefined", platform: "web", route: "/login?phone=0551234567" })).statusCode).toBe(204);
    expect((await report({ name: "TypeError", message: "x is undefined", platform: "ios", appVersion: "1.2.0" }, factory.token)).statusCode).toBe(204);
    const rows = await ctx.db.query<{ route: string | null; user_id: string | null }>(
      "SELECT route, user_id FROM error_events WHERE source='client' ORDER BY id",
    );
    expect(rows).toEqual([
      { route: "/login", user_id: null },
      { route: null, user_id: factory.userId },
    ]);
  });

  it("يرفض البلاغ الناقص أو الطويل", async () => {
    expect((await report({ name: "E", message: "m", platform: "windows" })).statusCode).toBe(400);
    expect((await report({ name: "E", message: "m".repeat(1001), platform: "web" })).statusCode).toBe(400);
  });
});

describe("لوحة الأخطاء", () => {
  it("للمالك والمدير العام بس", async () => {
    expect((await errors(owner.token)).statusCode).toBe(200);
    expect((await errors(manager.token)).statusCode).toBe(200);
    expect((await errors(support.token)).statusCode).toBe(403);
    expect((await errors(factory.token)).statusCode).toBe(403);
  });

  it("تجمّع نفس الخطأ، وتحسب المستخدمين، وتدوّر بالرقم المرجعي", async () => {
    ctx.clock.advance(60_000);
    const r1 = (await ctx.app.inject({ method: "GET", url: "/v1/test/boom", headers: auth(factory.token) })).json().error.ref as string;
    const groups = (await errors(owner.token)).json().groups as { source: string; count: number; users: number; lastRef: string | null }[];
    const server = groups.find((g) => g.source === "server")!;
    expect(server).toMatchObject({ count: 2, users: 1, lastRef: r1 });
    const client = groups.find((g) => g.source === "client")!;
    expect(client).toMatchObject({ count: 2, users: 1 });

    const byRef = (await errors(manager.token, `?ref=${r1.toLowerCase()}`)).json().groups;
    expect(byRef).toHaveLength(1);
    expect(byRef[0].source).toBe("server");
    expect((await errors(manager.token, "?ref=ZZZZZZZZ")).json().groups).toHaveLength(0);
    expect((await errors(manager.token, "?days=3")).statusCode).toBe(400);
  });

  it("تنحذف بعد ٩٠ يوم", async () => {
    ctx.clock.advance(91 * 86400_000);
    const res = await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(res.errorsPurged).toBe(4);
    expect((await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM error_events"))[0].n).toBe(0);
  });
});

describe("حد البلاغات", () => {
  it("١٠ بلاغات في الدقيقة لكل جهاز", async () => {
    const strict = await createTestCtx({ strictRateLimits: true });
    try {
      const codes: number[] = [];
      for (let i = 0; i < 11; i++) {
        codes.push(
          (await strict.app.inject({ method: "POST", url: "/v1/client-errors", payload: { name: "E", message: `m${i}`, platform: "web" } })).statusCode,
        );
      }
      expect(codes.slice(0, 10).every((c) => c === 204)).toBe(true);
      expect(codes[10]).toBe(429);
    } finally {
      await strict.close();
    }
  });
});
