// المرحلة ٧ (القرار ٧٨) الأجزاء ٢ إلى ٤: التقرير الأسبوعي، وتصدير كل البيانات، ونقل الملكية، وبيئة التدريب.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import { createPgliteDb } from "./db.ts";
import { decryptOpenssl, readTar } from "./data-export.ts";
import type { EmailSender } from "./email.ts";
import { runScheduledJobs } from "./jobs.ts";
import { migrate } from "./migrate.ts";
import { buildApp } from "./app.ts";
import { memoryStorage } from "./storage.ts";
import { assertInstance, readInstanceEnv, resetTraining, TRAINING_ACCOUNTS } from "./training.ts";
import { auth, createTestCtx, PDF, validRequest, type TestCtx } from "./test-helpers.ts";

const KEY = "test-backup-key-0123456789-abcdefghijklmnop";
const HOUR = 3600_000;
const sent: { to: string; subject: string; text: string }[] = [];
const email: EmailSender = {
  enabled: true,
  async send(to, subject, text) {
    sent.push({ to, subject, text });
  },
};

let ctx: TestCtx;
let owner: { token: string; userId: string };
let gm: { token: string; userId: string };
let support: { token: string; userId: string };

type Method = "GET" | "POST" | "PUT";
const call = (method: Method, url: string, token?: string, payload?: object) =>
  ctx.app.inject({ method, url, ...(token ? { headers: auth(token) } : {}), ...(payload ? { payload } : {}) });
const notes = (userId: string, event: string) =>
  ctx.db.query<{ data: { title?: string; n?: number } }>("SELECT data FROM notifications WHERE user_id=$1 AND event=$2", [userId, event]);
/** رمز تحقق جديد للموظف (نقدّم الساعة دقيقتين عشان فاصل الدقيقة بين الرموز). */
async function stepUp(token: string, phone: string) {
  ctx.clock.advance(5 * 60_000);
  const r = await call("POST", "/v1/admin/step-up", token);
  expect(r.statusCode).toBe(202);
  return ctx.codes.get(phone)!;
}

beforeAll(async () => {
  ctx = await createTestCtx({ env: { BACKUP_ENCRYPTION_KEY: KEY }, email });
  // السبت ٥ ديسمبر ٢٠٢٦، ١٠ الصبح بالرياض.
  ctx.clock.now = new Date("2026-12-05T07:00:00Z");
  owner = await ctx.staff("0527000001", "owner");
  gm = await ctx.staff("0527000002", "general_manager");
  support = await ctx.staff("0527000003", "support");
  const factory = await ctx.factory("0527000004");
  const provider = await ctx.verifiedProvider("0567000001");
  // طلب مكتمل هذا الأسبوع، عشان التقرير فيه رقم.
  const id = (await call("POST", "/v1/requests", factory.token, validRequest)).json().request.id as string;
  const o = (await call("POST", `/v1/provider/requests/${id}/offers`, provider.token, { priceHalalas: 200_000, durationHours: 24, note: "جاهز" })).json().offer
    .id as string;
  const orderId = (await call("POST", `/v1/requests/${id}/offers/${o}/accept`, factory.token)).json().order.id as string;
  await call("POST", `/v1/provider/jobs/${orderId}/start`, provider.token);
  await call("POST", `/v1/provider/jobs/${orderId}/deliver`, provider.token);
  expect((await call("POST", `/v1/requests/${id}/confirm`, factory.token)).statusCode).toBe(200);
});
afterAll(async () => {
  await ctx.close();
});

describe("التقرير الأسبوعي", () => {
  it("ما يطلع قبل يومه وساعته", async () => {
    expect((await runScheduledJobs(ctx.db, ctx.clock.now)).weeklyReport).toBe(0);
    // الأحد ٦ ديسمبر ٧ الصبح بالرياض: قبل الساعة ٨.
    expect((await runScheduledJobs(ctx.db, new Date("2026-12-06T04:00:00Z"))).weeklyReport).toBe(0);
  });

  it("الأحد ٨ الصبح: تنبيه للمالك مرة وحدة، بأرقام بس", async () => {
    const at = new Date("2026-12-06T05:05:00Z");
    expect((await runScheduledJobs(ctx.db, at)).weeklyReport).toBe(1);
    expect((await runScheduledJobs(ctx.db, new Date(at.getTime() + HOUR))).weeklyReport).toBe(0);
    const n = await notes(owner.userId, "weekly_report");
    expect(n).toHaveLength(1);
    expect(n[0].data.title).toContain("1 طلب مكتمل");
    expect(await notes(gm.userId, "weekly_report")).toHaveLength(0);
    const [row] = await ctx.db.query<{ week_start: string; data: { current: { completed: number } } }>("SELECT week_start::text, data FROM weekly_reports");
    expect(row.week_start).toBe("2026-11-29");
    expect(row.data.current.completed).toBe(1);
  });

  it("الإيميل: يوصل بس بعد ما يتأكد برابط، وبدون أسماء أو جوالات", async () => {
    expect((await call("PUT", "/v1/admin/owner/email", gm.token, { email: "a@b.co" })).statusCode).toBe(403);
    expect((await call("PUT", "/v1/admin/owner/email", owner.token, { email: "مو إيميل" })).statusCode).toBe(400);
    const r = await call("PUT", "/v1/admin/owner/email", owner.token, { email: "Owner@Example.com" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ email: "owner@example.com", verified: false, verificationSent: true });
    // قبل التأكيد: «أرسل الحين» ما يرسل إيميل.
    const before = await call("POST", "/v1/admin/owner/weekly-report/send", owner.token);
    expect(before.json().emailed).toBe(false);
  });

  it("رابط التأكيد يشتغل مرة وحدة", async () => {
    ctx.clock.advance(60_000);
    await call("PUT", "/v1/admin/owner/email", owner.token, { email: "owner@example.com" });
    const msg = sent.at(-1)!;
    expect(msg.to).toBe("owner@example.com");
    const token = /token=([A-Za-z0-9_-]+)/.exec(msg.text)![1];
    const ok = await call("GET", `/v1/email/verify?token=${token}`);
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["content-type"]).toContain("text/html");
    expect((await call("GET", `/v1/email/verify?token=${token}`)).statusCode).toBe(400);
    const control = (await call("GET", "/v1/admin/owner/control", owner.token)).json();
    expect(control.email).toMatchObject({ verified: true, sendingReady: true });
    expect(control.weeklyReport.last.weekStart).toBe("2026-11-29");

    const now = await call("POST", "/v1/admin/owner/weekly-report/send", owner.token);
    expect(now.json().emailed).toBe(true);
    const mail = sent.at(-1)!;
    expect(mail.subject).toBe("ملخص أسبوع مزوّد");
    expect(mail.text).toContain("الطلبات المكتملة: 1");
    expect(mail.text).not.toMatch(/\+9665|مصنع/);
  });

  it("الإعداد: يتقفل من الإعدادات", async () => {
    expect((await call("PUT", "/v1/admin/settings/weeklyReport", owner.token, { value: { enabled: false, weekday: 0, hour: 8 } })).statusCode).toBe(200);
    expect((await runScheduledJobs(ctx.db, new Date("2026-12-13T05:05:00Z"))).weeklyReport).toBe(0);
    await call("PUT", "/v1/admin/settings/weeklyReport", owner.token, { value: { enabled: true, weekday: 0, hour: 8 } });
  });
});

describe("تصدير كل البيانات", () => {
  let downloadPath: string;

  it("للمالك بس، وبرمز تحقق جديد", async () => {
    expect((await call("POST", "/v1/admin/owner/exports", gm.token, { code: "000000" })).statusCode).toBe(403);
    await stepUp(owner.token, "+966527000001");
    const wrong = await call("POST", "/v1/admin/owner/exports", owner.token, { code: "000001" });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.code).toBe("otp_invalid");
  });

  it("ملف واحد مشفّر بمفتاح النسخ الاحتياطي، ورابط ساعة", async () => {
    // ملف في التخزين الخاص عشان نتأكد إن الملفات تدخل الأرشيف.
    const [doc] = await ctx.db.query<{ storage_key: string }>("SELECT storage_key FROM provider_documents LIMIT 1");
    await ctx.storage.put(doc.storage_key, PDF);
    const code = await stepUp(owner.token, "+966527000001");
    const r = await call("POST", "/v1/admin/owner/exports", owner.token, { code });
    expect(r.statusCode).toBe(201);
    const ex = r.json().export;
    expect(JSON.stringify(r.json())).not.toContain(KEY);
    expect(Date.parse(ex.expiresAt) - ctx.clock.now.getTime()).toBe(HOUR);
    downloadPath = ex.downloadPath;

    const dl = await ctx.app.inject({ method: "GET", url: downloadPath });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers["content-disposition"]).toMatch(/attachment; filename="mazood-export-.*\.tar\.enc"/);
    const enc = dl.rawPayload;
    expect(enc.subarray(0, 8).toString("ascii")).toBe("Salted__");
    await expect(decryptOpenssl(enc, "wrong-key-wrong-key-wrong-key-wrong")).rejects.toThrow();
    const files = readTar(await decryptOpenssl(enc, KEY));
    const data = JSON.parse(files.get("data.json")!.toString("utf8"));
    expect(data.tables.users.length).toBeGreaterThanOrEqual(5);
    expect(data.tables.sessions).toBeUndefined();
    expect(data.tables.otp_codes).toBeUndefined();
    expect(files.get(`files/${doc.storage_key}`)?.equals(PDF)).toBe(true);
    expect(files.get("manifest.sha256")!.toString("utf8")).toContain("data.json");

    expect((await notes(owner.userId, "data_exported")).length).toBe(1);
    const [a] = await ctx.db.query("SELECT 1 FROM audit_log WHERE action='data.export_all' AND actor_id=$1", [owner.userId]);
    expect(a).toBeTruthy();
  });

  it("الرابط المعدّل ما يشتغل، ومرة وحدة كل ٢٤ ساعة", async () => {
    expect((await ctx.app.inject({ method: "GET", url: downloadPath.replace(/sig=./, "sig=0") })).statusCode).toBe(403);
    const code = await stepUp(owner.token, "+966527000001");
    const again = await call("POST", "/v1/admin/owner/exports", owner.token, { code });
    expect(again.statusCode).toBe(429);
    expect(again.json().error.code).toBe("export_rate_limited");
  });

  it("بعد ساعة: الرابط ينتهي والملف ينمسح", async () => {
    ctx.clock.advance(HOUR + 60_000);
    expect((await ctx.app.inject({ method: "GET", url: downloadPath })).statusCode).toBe(403);
    const r = await runScheduledJobs(ctx.db, ctx.clock.now, { sms: { async send() {} }, push: null, storage: ctx.storage });
    expect(r.exportsPurged).toBe(1);
    const [row] = await ctx.db.query<{ storage_key: string }>("SELECT storage_key FROM data_exports");
    expect(await ctx.storage.get(row.storage_key)).toBeNull();
  });
});

describe("نقل الملكية", () => {
  const ownerPhone = "+966527000001";
  const gmPhone = "+966527000002";

  it("المالك الجديد لازم يكون موظف فعّال", async () => {
    expect(
      (await call("POST", "/v1/admin/owner/transfer", gm.token, { newOwnerPhone: "0527000001", oldOwnerAfter: "inactive", code: "000000" })).statusCode,
    ).toBe(403);
    const r = await call("POST", "/v1/admin/owner/transfer", owner.token, { newOwnerPhone: "0527000004", oldOwnerAfter: "general_manager", code: "000000" });
    expect(r.json().error.code).toBe("new_owner_not_staff");
    const self = await call("POST", "/v1/admin/owner/transfer", owner.token, { newOwnerPhone: "0527000001", oldOwnerAfter: "general_manager", code: "000000" });
    expect(self.json().error.code).toBe("new_owner_self");
  });

  it("إلغاء خلال المهلة", async () => {
    const code = await stepUp(owner.token, ownerPhone);
    const r = await call("POST", "/v1/admin/owner/transfer", owner.token, { newOwnerPhone: "0527000003", oldOwnerAfter: "general_manager", code });
    expect(r.statusCode).toBe(201);
    expect((await call("POST", "/v1/admin/owner/transfer/cancel", owner.token)).statusCode).toBe(200);
    expect((await call("GET", "/v1/admin/owner/transfer/incoming", support.token)).json().transfer).toBeNull();
    expect(await notes(support.userId, "owner_transfer_cancelled")).toHaveLength(1);
  });

  it("مهلة ٧٢ ساعة بتذكير يومي، ثم المالك الجديد يأكّد برمز من جواله", async () => {
    const code = await stepUp(owner.token, ownerPhone);
    const r = await call("POST", "/v1/admin/owner/transfer", owner.token, { newOwnerPhone: "0527000002", oldOwnerAfter: "general_manager", code });
    expect(r.statusCode).toBe(201);
    expect(r.json().transfer.toName).toBe("موظف تجريبي");
    // طلب ثاني وهذا ينتظر: مرفوض.
    const code2 = await stepUp(owner.token, ownerPhone);
    expect(
      (await call("POST", "/v1/admin/owner/transfer", owner.token, { newOwnerPhone: "0527000003", oldOwnerAfter: "inactive", code: code2 })).statusCode,
    ).toBe(409);

    // قبل المهلة: المدير العام ما يقدر يأكّد.
    const early = await call("GET", "/v1/admin/owner/transfer/incoming", gm.token);
    expect(early.json().transfer.canAccept).toBe(false);
    const gmCode = await stepUp(gm.token, gmPhone);
    expect((await call("POST", "/v1/admin/owner/transfer/accept", gm.token, { code: gmCode })).json().error.code).toBe("transfer_not_ready");

    // تذكير يومي للمالك.
    const before = (await notes(owner.userId, "owner_transfer_pending")).length;
    ctx.clock.advance(25 * HOUR);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect((await notes(owner.userId, "owner_transfer_pending")).length).toBe(before + 1);

    // بعد ٧٢ ساعة: المالك الجديد ينبلّغ ويأكّد.
    ctx.clock.advance(48 * HOUR);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    expect(await notes(gm.userId, "owner_transfer_ready")).toHaveLength(1);
    expect((await call("GET", "/v1/admin/owner/transfer/incoming", gm.token)).json().transfer.canAccept).toBe(true);
    // الموظف الثاني ما يقدر يأكّد مكانه.
    expect((await call("POST", "/v1/admin/owner/transfer/accept", support.token, { code: "123456" })).statusCode).toBe(404);
    const okCode = await stepUp(gm.token, gmPhone);
    expect((await call("POST", "/v1/admin/owner/transfer/accept", gm.token, { code: okCode })).statusCode).toBe(200);

    const roles = await ctx.db.query<{ user_id: string; role: string; active: boolean }>("SELECT user_id, role, active FROM staff WHERE user_id IN ($1,$2)", [
      owner.userId,
      gm.userId,
    ]);
    expect(roles.find((x) => x.user_id === gm.userId)!.role).toBe("owner");
    expect(roles.find((x) => x.user_id === owner.userId)!.role).toBe("general_manager");
    expect((await call("GET", "/v1/admin/owner", gm.token)).statusCode).toBe(200);
    expect((await call("GET", "/v1/admin/owner", owner.token)).statusCode).toBe(403);
    const [a] = await ctx.db.query("SELECT 1 FROM audit_log WHERE action='owner_transfer.completed'");
    expect(a).toBeTruthy();
  });

  it("طلب ما تأكّد خلال ٧ أيام بعد المهلة: ينتهي", async () => {
    // المالك الحين gm. ينقلها للموظف (خدمة العملاء) ويتوقف بعدها.
    const code = await stepUp(gm.token, gmPhone);
    expect((await call("POST", "/v1/admin/owner/transfer", gm.token, { newOwnerPhone: "0527000003", oldOwnerAfter: "inactive", code })).statusCode).toBe(201);
    ctx.clock.advance((72 + 7 * 24 + 1) * HOUR);
    await runScheduledJobs(ctx.db, ctx.clock.now);
    const [t] = await ctx.db.query<{ status: string }>("SELECT status FROM owner_transfers ORDER BY created_at DESC LIMIT 1");
    expect(t.status).toBe("expired");
  });
});

describe("بيئة التدريب", () => {
  it("الإعدادات: التدريب ما يرسل إيميل، والإنتاج الحقيقي يرفض إيميل الطرفية", () => {
    expect(loadConfig({ NODE_ENV: "test", MAZOOD_ENV: "training", EMAIL_PROVIDER: "console" }).emailProvider).toBe("none");
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://x",
        AUTH_SECRET: "a".repeat(40),
        DATA_ENCRYPTION_KEY: "b".repeat(40),
        SMS_PROVIDER: "none",
        CORS_ORIGINS: "https://mazood.sa",
        STORAGE_DIR: "/data",
        EMAIL_PROVIDER: "console",
      }),
    ).toThrow(/EMAIL_PROVIDER/);
  });

  it("الحماية: خادم التدريب يرفض قاعدة فيها بيانات حقيقية، والعكس", async () => {
    // ctx.db فيها مستخدمين وما عليها علامة: حقيقية.
    await expect(assertInstance(ctx.db, "training")).rejects.toThrow(/حقيقية/);
    await assertInstance(ctx.db, "live");
    expect(await readInstanceEnv(ctx.db)).toBe("live");
    await expect(resetTraining(ctx.db, ctx.storage, loadConfig({ NODE_ENV: "test", MAZOOD_ENV: "training" }))).rejects.toThrow();
    // ما انمسح شي.
    const [{ n }] = await ctx.db.query<{ n: number }>("SELECT count(*)::int AS n FROM users");
    expect(n).toBeGreaterThan(0);

    const fresh = await createPgliteDb();
    await migrate(fresh);
    await assertInstance(fresh, "training");
    await expect(assertInstance(fresh, "live")).rejects.toThrow(/تدريب/);
    await fresh.close();
  });

  it("بيانات وهمية جاهزة، ورمز دخول ثابت، والشريط يعرف إنها تدريب", async () => {
    const db = await createPgliteDb();
    const storage = memoryStorage();
    const config = loadConfig({ NODE_ENV: "test", MAZOOD_ENV: "training" });
    const seeded = await resetTraining(db, storage, config);
    expect(seeded).toMatchObject({ staff: 5, factories: 3, providers: 3, pendingProviders: 2 });
    expect(await readInstanceEnv(db)).toBe("training");
    const [counts] = await db.query<{ req: number; disputes: number; tickets: number; pending: number }>(
      `SELECT (SELECT count(*)::int FROM requests) AS req, (SELECT count(*)::int FROM disputes) AS disputes,
              (SELECT count(*)::int FROM support_tickets) AS tickets, (SELECT count(*)::int FROM providers WHERE status='pending') AS pending`,
    );
    expect(counts).toMatchObject({ req: 10, disputes: 1, tickets: 2, pending: 2 });
    const statuses = (await db.query<{ status: string }>("SELECT DISTINCT status FROM requests")).map((r) => r.status).sort();
    expect(statuses).toEqual(expect.arrayContaining(["awaiting_offers", "completed", "cancelled", "delivered"]));

    const sms: string[] = [];
    const app = await buildApp({
      db,
      sms: {
        async send(p) {
          sms.push(p);
        },
      },
      config,
      storage,
    });
    expect((await app.inject({ method: "GET", url: "/v1/meta" })).json()).toEqual({ env: "training" });
    const phone = TRAINING_ACCOUNTS.verification;
    await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone } });
    const login = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone, code: "123456" } });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.staffRole).toBe("verification");

    // الإعادة من اللوحة: للمدير العام، وترجّع نفس البيانات.
    const ver = login.json().token as string;
    expect((await app.inject({ method: "POST", url: "/v1/admin/training/reset", headers: auth(ver) })).statusCode).toBe(403);
    await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: TRAINING_ACCOUNTS.general_manager } });
    const gmTok = (
      await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone: TRAINING_ACCOUNTS.general_manager, code: "123456" } })
    ).json().token as string;
    await db.query("INSERT INTO instance_info (key, value) VALUES ('trainee_change', 'x')");
    const reset = await app.inject({ method: "POST", url: "/v1/admin/training/reset", headers: auth(gmTok) });
    expect(reset.statusCode).toBe(200);
    const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM requests");
    expect(n).toBe(10);
    expect(await db.query("SELECT 1 FROM instance_info WHERE key='trainee_change'")).toHaveLength(0);
    await app.close();
    await db.close();
  }, 120_000);

  it("الخادم الحقيقي: مسار الإعادة ما له وجود", async () => {
    expect((await call("POST", "/v1/admin/training/reset", owner.token)).statusCode).toBe(404);
    expect((await call("GET", "/v1/meta")).json()).toEqual({ env: "live" });
  });
});
