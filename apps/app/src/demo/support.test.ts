// «اكتب لنا» والأسئلة الشائعة في النسخة التجريبية (القرار ٧٧): نفس شكل ردود الخادم الحقيقي.
import { DEFAULT_FAQ } from "@mazood/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { notificationHref } from "@/api/mapping";
import { demoApi, resetDemo } from "./server";

const login = async (phone: string, as?: "provider") =>
  (await demoApi<{ token: string }>("POST", "/v1/auth/otp/verify", { phone, code: "123456", ...(as ? { as } : {}) }, null)).token;

beforeEach(() => resetDemo());

describe("الدعم في النسخة التجريبية", () => {
  it("الأسئلة الشائعة: الافتراضية لكل نوع", async () => {
    const r = await demoApi<{ faq: { factory: unknown[]; provider: unknown[] } }>("GET", "/v1/faq", undefined, null);
    expect(r.faq.factory).toHaveLength(DEFAULT_FAQ.factory.length);
    expect(r.faq.provider).toHaveLength(DEFAULT_FAQ.provider.length);
  });

  it("اكتب لنا: تنحفظ، وكل واحد يشوف رسائله بس، والرد يضيف رسالة", async () => {
    const f = await login("0500000101");
    const other = await login("0500000102");
    const { ticket } = await demoApi<{ ticket: { id: string; status: string; number: number } }>(
      "POST",
      "/v1/support/tickets",
      { topic: "account", body: "سؤال عن حسابي" },
      f,
    );
    expect(ticket.status).toBe("new");
    expect((await demoApi<{ tickets: unknown[] }>("GET", "/v1/support/tickets", undefined, f)).tickets).toHaveLength(1);
    expect((await demoApi<{ tickets: unknown[] }>("GET", "/v1/support/tickets", undefined, other)).tickets).toHaveLength(0);
    await expect(demoApi("GET", `/v1/support/tickets/${ticket.id}`, undefined, other)).rejects.toMatchObject({ code: "not_found" });
    const v = await demoApi<{ messages: unknown[] }>("POST", `/v1/support/tickets/${ticket.id}/messages`, { body: "وزيادة على كذا" }, f);
    expect(v.messages).toHaveLength(2);
    await expect(demoApi("POST", "/v1/support/tickets", { topic: "account", body: "x" }, f)).rejects.toMatchObject({ code: "validation" });
  });

  it("٥ رسائل باليوم بالكثير", async () => {
    const f = await login("0500000103");
    for (let i = 0; i < 5; i++) await demoApi("POST", "/v1/support/tickets", { topic: "other", body: `سؤال رقم ${i}` }, f);
    await expect(demoApi("POST", "/v1/support/tickets", { topic: "other", body: "سؤال زيادة" }, f)).rejects.toMatchObject({ code: "tickets_limit" });
  });

  it("رابط التنبيه يفتح التذكرة", () => {
    expect(notificationHref({ screen: "ticket", id: "abc" })).toBe("/ticket/abc");
    expect(notificationHref({ screen: "admin_ticket", id: "abc" })).toBe("/admin/ticket/abc");
  });
});
