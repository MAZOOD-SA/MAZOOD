import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

describe("إعدادات الإنتاج", () => {
  const good = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://x",
    AUTH_SECRET: "a".repeat(40),
    CORS_ORIGINS: "https://example.sa",
    SMS_PROVIDER: "none",
    DATA_ENCRYPTION_KEY: "b".repeat(40),
    STORAGE_DIR: "/srv/mazood-files",
  };
  it("تقبل إعداد كامل", () => expect(loadConfig(good).env).toBe("production"));
  it("ترفض رسائل الطرفية في الإنتاج", () => expect(() => loadConfig({ ...good, SMS_PROVIDER: "console" })).toThrow(/SMS_PROVIDER/));
  it("ترفض سر قصير أو ناقص", () => {
    expect(() => loadConfig({ ...good, AUTH_SECRET: "short" })).toThrow();
    expect(() => loadConfig({ ...good, AUTH_SECRET: undefined })).toThrow();
  });
  it("ترفض بدون مفتاح تشفير أو مكان تخزين، أو مفتاح يساوي سر الدخول", () => {
    expect(() => loadConfig({ ...good, DATA_ENCRYPTION_KEY: undefined })).toThrow(/DATA_ENCRYPTION_KEY/);
    expect(() => loadConfig({ ...good, STORAGE_DIR: undefined })).toThrow(/STORAGE_DIR/);
    expect(() => loadConfig({ ...good, DATA_ENCRYPTION_KEY: good.AUTH_SECRET })).toThrow(/يختلف/);
  });
  it("ترفض بدون قاعدة بيانات", () => expect(() => loadConfig({ ...good, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/));
  it("التطوير يشتغل بدون إعدادات", () => expect(loadConfig({}).smsProvider).toBe("console"));
  it("النطاق: عناوين CORS في الإنتاج لازم https بدون مسار ولا *", () => {
    expect(loadConfig({ ...good, CORS_ORIGINS: "https://mazwad.com, https://www.mazwad.com" }).corsOrigins).toEqual([
      "https://mazwad.com",
      "https://www.mazwad.com",
    ]);
    expect(() => loadConfig({ ...good, CORS_ORIGINS: "http://mazwad.com" })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...good, CORS_ORIGINS: "*" })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...good, CORS_ORIGINS: "https://mazwad.com/app" })).toThrow(/CORS_ORIGINS/);
  });
  it("تقنيات: تحتاج الرمز واسم المرسل", () => {
    expect(() => loadConfig({ ...good, SMS_PROVIDER: "taqnyat" })).toThrow(/TAQNYAT_API_TOKEN/);
    expect(() => loadConfig({ ...good, SMS_PROVIDER: "taqnyat", TAQNYAT_API_TOKEN: "t" })).toThrow(/SMS_SENDER_NAME/);
    const c = loadConfig({ ...good, SMS_PROVIDER: "taqnyat", TAQNYAT_API_TOKEN: "t", SMS_SENDER_NAME: "MAZWAD" });
    expect(c).toMatchObject({ smsProvider: "taqnyat", taqnyatApiToken: "t", smsSenderName: "MAZWAD" });
  });
});
