// فحص صحة الخادم ورؤوس الأمان (الفحص الأمني وتجهيز النشر، docs/deploy.md).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCtx, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await createTestCtx();
});
afterAll(async () => {
  await ctx.close();
});

describe("فحص الصحة", () => {
  it("/health يرد دائمًا، و/health/ready يتأكد إن قاعدة البيانات ترد", async () => {
    expect((await ctx.app.inject({ method: "GET", url: "/health" })).json()).toEqual({ ok: true });
    const ready = await ctx.app.inject({ method: "GET", url: "/health/ready" });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ ok: true });
  });

  it("رؤوس الأمان على كل رد", async () => {
    const r = await ctx.app.inject({ method: "GET", url: "/health" });
    expect(r.headers["x-frame-options"]).toBe("DENY");
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["cache-control"]).toBe("no-store");
    // HSTS في الإنتاج بس (الاختبارات تشتغل بإعداد test).
    expect(r.headers["strict-transport-security"]).toBeUndefined();
  });
});
