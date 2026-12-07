// مزوّد الرسائل تقنيات (docs/deploy.md): نتأكد من شكل الطلب ومن التعامل مع الرفض، بدون إرسال حقيقي.
import { describe, expect, it } from "vitest";
import { taqnyatSms } from "./sms.ts";

type Call = { url: string; init: { method: string; headers: Record<string, string>; body: string } };
const fakeFetch = (status: number, body: string, calls: Call[] = []) => ({
  calls,
  fetch: async (url: string, init: Call["init"]) => {
    calls.push({ url, init });
    return { status, text: async () => body };
  },
});

describe("تقنيات", () => {
  it("يرسل POST بـ JSON ورمز Bearer، والرقم دولي بدون +", async () => {
    const f = fakeFetch(201, JSON.stringify({ statusCode: 201, messageId: 1 }));
    await taqnyatSms({ token: "tok-123", sender: "MAZWAD", fetch: f.fetch }).send("+966501234567", "رمز التحقق: 123456");
    expect(f.calls).toHaveLength(1);
    const [c] = f.calls;
    expect(c.url).toBe("https://api.taqnyat.sa/v1/messages");
    expect(c.init.method).toBe("POST");
    expect(c.init.headers.authorization).toBe("Bearer tok-123");
    expect(c.init.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(c.init.body)).toEqual({ recipients: ["966501234567"], body: "رمز التحقق: 123456", sender: "MAZWAD" });
  });

  it("الرفض يرمي خطأ فيه السبب، بدون نص الرسالة والرقم كامل", async () => {
    const f = fakeFetch(401, JSON.stringify({ statusCode: 401, message: "invalid credentials information" }));
    const err = await taqnyatSms({ token: "bad", sender: "MAZWAD", fetch: f.fetch })
      .send("+966501234567", "رمز التحقق: 654321")
      .catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("401");
    expect((err as Error).message).toContain("invalid credentials");
    expect((err as Error).message).not.toContain("654321");
    expect((err as Error).message).not.toContain("501234567");
  });

  it("رد مو JSON: الخطأ برقم الحالة بس", async () => {
    const f = fakeFetch(502, "<html>bad gateway</html>");
    await expect(taqnyatSms({ token: "t", sender: "S", fetch: f.fetch }).send("+966501234567", "x")).rejects.toThrow(/502/);
  });
});
