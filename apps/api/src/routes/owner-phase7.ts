// مسارات المرحلة ٧ الباقية (القرار ٧٨، docs/plans/phase-7.md): التقرير الأسبوعي، وتصدير كل البيانات،
// ونقل الملكية، وبيئة التدريب. المنطق في weekly-report.ts وdata-export.ts وowner-transfer.ts وtraining.ts.
//
//   POST /v1/admin/step-up                         رمز تحقق جديد على جوال الموظف نفسه (للتصدير ونقل الملكية)
//   GET  /v1/admin/owner/control                   «قرارات المالك»: الإيميل، والتقرير، والتصدير، ونقل الملكية
//   PUT  /v1/admin/owner/email                     المالك يدخل إيميله (يوصله رابط تأكيد)
//   GET  /v1/email/verify?token=                   رابط التأكيد (صفحة بسيطة)
//   POST /v1/admin/owner/weekly-report/send        «أرسل التقرير الحين»
//   POST /v1/admin/owner/exports                   تصدير كل البيانات (data.export_all + رمز تحقق، مرة كل ٢٤ ساعة)
//   GET  /v1/admin/owner/exports/:id/download      التحميل برابط موقّع (ساعة)
//   POST /v1/admin/owner/transfer                  طلب نقل الملكية (رمز تحقق، مهلة ٧٢ ساعة)
//   POST /v1/admin/owner/transfer/cancel           المالك يلغي
//   GET  /v1/admin/owner/transfer/incoming         المالك الجديد يشوف الطلب اللي ينتظره
//   POST /v1/admin/owner/transfer/accept           المالك الجديد يأكّد برمز من جواله
//   POST /v1/admin/training/reset                  يرجّع بيئة التدريب لحالتها الأولى (في التدريب بس)
import { dataExportBody, ownerEmailBody, ownerTransferAcceptBody, ownerTransferBody } from "@mazood/shared";
import type { FastifyInstance } from "fastify";
import { requestOtp, TRAINING_OTP } from "../auth.ts";
import { audit } from "../audit.ts";
import { createDataExport, lastDataExport, openDataExport } from "../data-export.ts";
import { ApiError } from "../errors.ts";
import { actorOf, parse, type Ctx, type Guards } from "../http.ts";
import { acceptTransfer, cancelTransfer, incomingTransfer, pendingTransfer, startTransfer } from "../owner-transfer.ts";
import { getSettings } from "../settings.ts";
import { resetTraining } from "../training.ts";
import { lastWeeklyReport, ownerEmailStatus, sendWeeklyReportNow, setOwnerEmail, verifyOwnerEmail } from "../weekly-report.ts";
import { uuidParam } from "./execution.ts";

const page = (title: string, body: string) =>
  `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;padding:24px"><h1>${title}</h1><p>${body}</p></body></html>`;

export function ownerPhase7Routes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  const { db } = ctx;
  const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max: ctx.strictRateLimits ? max : 100_000, timeWindow } } });
  const exportDeps = () => ({ db, storage: ctx.storage, authSecret: ctx.config.authSecret, backupKey: ctx.config.backupEncryptionKey });

  // رمز تحقق جديد لعملية حساسة. نفس حدود رمز الدخول (auth.ts) لنفس الرقم.
  app.post("/v1/admin/step-up", limit(10, "10 minutes"), async (req, reply) => {
    const u = await g.requireStaff(req);
    const fixedCode = ctx.config.mazoodEnv === "training" ? TRAINING_OTP : undefined;
    const r = await requestOtp(db, ctx.sms, ctx.config.authSecret, u.phone, ctx.now(), { fixedCode });
    return reply.status(202).send({ ok: true, retryAfterSeconds: r.retryAfterSeconds });
  });

  app.get("/v1/admin/owner/control", async (req) => {
    const u = await g.requireStaff(req, "owner.dashboard");
    return {
      email: { ...(await ownerEmailStatus(db, u.id)), sendingReady: ctx.email.enabled },
      weeklyReport: { settings: (await getSettings(db)).weeklyReport, last: await lastWeeklyReport(db) },
      exports: { ready: !!ctx.config.backupEncryptionKey, last: await lastDataExport(db) },
      transfer: await pendingTransfer(db),
    };
  });

  app.put("/v1/admin/owner/email", limit(5, "1 hour"), async (req) => {
    const u = await g.requireStaff(req, "owner.dashboard");
    const { email } = parse(ownerEmailBody, req.body);
    const r = await setOwnerEmail(db, ctx.email, u, email, ctx.config.publicApiUrl, ctx.now());
    return { ...(await ownerEmailStatus(db, u.id)), sendingReady: ctx.email.enabled, verificationSent: r.sent };
  });

  app.get("/v1/email/verify", limit(20, "10 minutes"), async (req, reply) => {
    const token = String((req.query as { token?: string }).token ?? "");
    const ok = await verifyOwnerEmail(db, token, ctx.now());
    reply.type("text/html; charset=utf-8").header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'");
    return ok
      ? page("تأكّد إيميلك", "بيوصلك التقرير الأسبوعي على هذا الإيميل. تقدر تقفل الصفحة.")
      : reply.status(400).send(page("الرابط ما يشتغل", "انتهى أو استُخدم قبل. ادخل لوحة المالك واكتب إيميلك مرة ثانية."));
  });

  app.post("/v1/admin/owner/weekly-report/send", limit(5, "1 hour"), async (req) => {
    const u = await g.requireStaff(req, "owner.dashboard");
    return sendWeeklyReportNow(db, ctx.email, u, ctx.now());
  });

  app.post("/v1/admin/owner/exports", limit(5, "1 hour"), async (req, reply) => {
    const u = await g.requireStaff(req, "data.export_all");
    const { code } = parse(dataExportBody, req.body);
    reply.code(201);
    return { export: await createDataExport(exportDeps(), u, code, ctx.now()) };
  });

  // التحميل برابط موقّع (مثل المستندات): ينفتح من المتصفح مباشرة بدون رأس الدخول.
  app.get("/v1/admin/owner/exports/:id/download", limit(10, "10 minutes"), async (req, reply) => {
    const f = await openDataExport(exportDeps(), uuidParam(req, "id"), req.query as Record<string, string>, ctx.now());
    return reply.type("application/octet-stream").header("content-disposition", `attachment; filename="${f.filename}"`).send(f.bytes);
  });

  app.post("/v1/admin/owner/transfer", limit(5, "1 hour"), async (req, reply) => {
    const u = await g.requireStaff(req, "data.export_all");
    reply.code(201);
    return { transfer: await startTransfer(db, ctx.config.authSecret, u, parse(ownerTransferBody, req.body), ctx.now()) };
  });

  app.post("/v1/admin/owner/transfer/cancel", async (req) => {
    const u = await g.requireStaff(req, "owner.dashboard");
    await cancelTransfer(db, u, ctx.now());
    return { ok: true };
  });

  // المالك الجديد (أي موظف فعّال) يشوف الطلب اللي ينتظره ويأكّده. الخادم يتأكد إنه هو المقصود.
  app.get("/v1/admin/owner/transfer/incoming", async (req) => {
    const u = await g.requireStaff(req);
    return { transfer: await incomingTransfer(db, u.id, ctx.now()) };
  });

  app.post("/v1/admin/owner/transfer/accept", limit(10, "1 hour"), async (req) => {
    const u = await g.requireStaff(req);
    await acceptTransfer(db, ctx.config.authSecret, u, parse(ownerTransferAcceptBody, req.body).code, ctx.now());
    return { ok: true };
  });

  app.post("/v1/admin/training/reset", limit(3, "1 hour"), async (req) => {
    const u = await g.requireStaff(req, "training.reset");
    if (ctx.config.mazoodEnv !== "training") throw new ApiError(404, "not_found");
    await audit(db, actorOf(u), "training.reset");
    // الإعادة تمسح الجلسات بعد: الموظف يدخل من جديد بالرمز الثابت.
    return { seeded: await resetTraining(db, ctx.storage, ctx.config, ctx.now()) };
  });
}
