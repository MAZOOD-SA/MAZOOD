// وضع التجربة (القرار ٧١): الطلبات الجديدة في الأقسام المفتوحة بس، والإعداد من اللوحة.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auth, createTestCtx, validRequest, type TestCtx } from "./test-helpers.ts";

let ctx: TestCtx;
let factory: { token: string };
let owner: { token: string };
let support: { token: string };

const call = (method: "GET" | "POST" | "PUT", url: string, token?: string, payload?: object) =>
  ctx.app.inject({ method, url, ...(token ? { headers: auth(token) } : {}), ...(payload ? { payload } : {}) });

beforeAll(async () => {
  ctx = await createTestCtx();
  factory = await ctx.factory("0527000001", "مصنع التجربة");
  owner = await ctx.staff("0527000002", "owner");
  support = await ctx.staff("0527000003", "support");
});
afterAll(async () => {
  await ctx.close();
});

describe("وضع التجربة", () => {
  it("الافتراضي: كل الأقسام مفتوحة", async () => {
    const r = await call("GET", "/v1/categories/open");
    expect(r.statusCode).toBe(200);
    expect(r.json().open).toContain("cleaning");
    expect((await call("POST", "/v1/requests", factory.token, { ...validRequest, category: "cleaning", typeId: "tools" })).statusCode).toBe(201);
  });

  it("المالك يفتح النقل بس: باقي الأقسام ترفض الطلب الجديد", async () => {
    expect((await call("PUT", "/v1/admin/settings/openCategories", support.token, { value: ["transport"] })).statusCode).toBe(403);
    expect((await call("PUT", "/v1/admin/settings/openCategories", owner.token, { value: [] })).statusCode).toBe(400);
    expect((await call("PUT", "/v1/admin/settings/openCategories", owner.token, { value: ["transport"] })).statusCode).toBe(200);
    expect((await call("GET", "/v1/categories/open")).json().open).toEqual(["transport"]);
    const closed = await call("POST", "/v1/requests", factory.token, { ...validRequest, category: "cleaning", typeId: "tools" });
    expect(closed.statusCode).toBe(400);
    expect(closed.json().error.code).toBe("category_closed");
    expect((await call("POST", "/v1/requests", factory.token, validRequest)).statusCode).toBe(201);
  });
});
