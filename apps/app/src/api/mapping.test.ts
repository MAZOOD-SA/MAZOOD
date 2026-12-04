import { describe, expect, it } from "vitest";
import { CATEGORY_TYPES } from "@mazood/shared";
import { CATEGORIES } from "@/data/categories";
import { strings } from "@/i18n/strings";
import { ApiClientError } from "./errors";
import { errorKey, errorText, fromServerRequest } from "./mapping";

describe("fromServerRequest", () => {
  it("يبني العنوان من نوع الطلب ويحفظ نص المستخدم", () => {
    const r = fromServerRequest({
      id: "x",
      category: "transport",
      typeId: "flatbed",
      details: "نقل ماكينة",
      area: "المرحلة الثانية",
      location: "سدير",
      cityId: "sudair",
      when: "today",
      status: "awaiting_offers",
      createdAt: "2026-11-22T10:00:00Z",
    });
    expect(r.title.ar).toBe("سطحة");
    expect(r.details.en).toBe("نقل ماكينة");
    expect(r.area).toBe("المرحلة الثانية");
  });
});

describe("تطابق الأقسام بين الواجهة والخادم", () => {
  it("كل قسم ونوع في الواجهة موجود في قواعد الخادم، والعكس", () => {
    const ui = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.types.map((t) => t.id)]));
    expect(ui).toEqual(Object.fromEntries(Object.entries(CATEGORY_TYPES).map(([k, v]) => [k, [...v]])));
  });
});

describe("errorKey", () => {
  it("يختار رسالة لكل رمز", () => {
    expect(errorKey("otp_cooldown")).toBe("otpCooldown");
    expect(errorKey("network")).toBe("networkError");
    expect(errorKey("whatever")).toBe("serverError");
  });
});

describe("errorText", () => {
  const t = (key: keyof typeof strings.ar, vars?: Record<string, string | number>) =>
    strings.ar[key].replace(/\{(\w+)\}/g, (_m, k: string) => String(vars?.[k] ?? ""));
  it("خلل الخادم: الرسالة ومعها الرقم المرجعي", () => {
    expect(errorText(t, new ApiClientError(500, "internal", undefined, "K7PQ2MXA"))).toBe(`${strings.ar.serverError} الرقم المرجعي: K7PQ2MXA`);
  });
  it("الرفض المعروف بدون رقم، وأي خطأ ثاني رسالة عامة", () => {
    expect(errorText(t, new ApiClientError(429, "rate_limited"))).toBe(strings.ar.otpRateLimited);
    expect(errorText(t, new Error("boom"))).toBe(strings.ar.serverError);
  });
});
