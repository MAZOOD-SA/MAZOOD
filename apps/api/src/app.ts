// بناء تطبيق الـ API. كل الصلاحيات تُفحص هنا في الخادم، والواجهة ما تُصدَّق أبدًا.
// المسارات مقسّمة في routes/: الدخول، والمصنع، والمزوّد، ولوحة الإدارة.
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { OrderFlowError, UPLOAD_MAX_BYTES } from "@mazood/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import type { Config } from "./config.ts";
import { createCryptoBox } from "./crypto-box.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { cleanError, describeThrown, newRequestId, recordError, scrub } from "./error-log.ts";
import { CSRF_HEADER, CSRF_VALUE, makeGuards, readSessionToken, type Ctx } from "./http.ts";
import { sessionUserByToken } from "./auth.ts";
import { notificationRoutes } from "./routes/notifications.ts";
import { dealRoomRoutes } from "./routes/deal-room.ts";
import { marketRoutes } from "./routes/market.ts";
import { marketAdminRoutes } from "./routes/market-admin.ts";
import { customerAdminRoutes } from "./routes/customers-admin.ts";
import { adminRoutes } from "./routes/admin.ts";
import { phase6AdminRoutes } from "./routes/phase6-admin.ts";
import { platformAdminRoutes } from "./routes/platform-admin.ts";
import { accountRoutes } from "./routes/account.ts";
import { authRoutes } from "./routes/auth.ts";
import { cancellationRoutes } from "./routes/cancellations.ts";
import { factoryRoutes } from "./routes/factory.ts";
import { offerRoutes } from "./routes/offers.ts";
import { executionRoutes } from "./routes/execution.ts";
import { requestPhotoRoutes } from "./routes/request-photos.ts";
import { providerRoutes } from "./routes/provider.ts";
import { inviteRoutes } from "./routes/invites.ts";
import { errorRoutes } from "./routes/errors.ts";
import { ownerRoutes } from "./routes/owner.ts";
import { ownerPhase7Routes } from "./routes/owner-phase7.ts";
import { providerFromConfig } from "./agents/index.ts";
import type { ModelProvider } from "./agents/model.ts";
import type { SmsSender } from "./sms.ts";
import { noEmail, type EmailSender } from "./email.ts";
import { memoryStorage, type FileStorage } from "./storage.ts";

export type AppDeps = {
  db: Db;
  sms: SmsSender;
  config: Config;
  storage?: FileStorage;
  now?: () => Date;
  /** في الاختبارات نرفع حدود الـ IP عشان ما تتداخل، وعندنا اختبار مخصص يشغّلها. */
  strictRateLimits?: boolean;
  /** خدمة الوكلاء. الاختبارات تعطي نموذج وهمي. بدونها: من الإعدادات (AI_PROVIDER). */
  ai?: ModelProvider | null;
  /** الإيميل. بدونه: ما فيه إيميل (التنبيه داخل التطبيق يكفي). */
  email?: EmailSender;
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const ctx: Ctx = {
    db: deps.db,
    sms: deps.sms,
    config,
    storage: deps.storage ?? memoryStorage(),
    box: createCryptoBox(config.dataEncryptionKey),
    now: deps.now ?? (() => new Date()),
    strictRateLimits: deps.strictRateLimits ?? config.env !== "test",
    ai: deps.ai !== undefined ? deps.ai : providerFromConfig(config),
    email: deps.email ?? noEmail,
  };

  // السجلات (القرار ٧٣): كل طلب له رقم مرجعي (req.id) يطلع في الرأس x-request-id ومع رسالة الخطأ،
  // فلما يتصل العميل نلقى طلبه. ما نقبل رقم من العميل (requestIdHeader: false) عشان ما يُزوَّر.
  // وما نكتب في السجل جسم الطلب ولا الاستعلام في الرابط (ممكن فيها جوال أو رمز)، ولا الكوكي ولا الرمز.
  const app = Fastify({
    logger:
      config.env === "test"
        ? false
        : {
            level: "info",
            redact: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
            serializers: {
              req: (req: { method: string; url: string; ip?: string }) => ({ method: req.method, url: scrub(req.url.split("?")[0]), ip: req.ip }),
            },
          },
    genReqId: () => newRequestId(),
    requestIdHeader: false,
    requestIdLogLabel: "ref",
    trustProxy: config.trustProxy,
    bodyLimit: 100 * 1024,
  });

  // CORS: بس الأصول المسموحة. credentials عشان الموقع يرسل كوكي الجلسة.
  // في التطوير بدون قائمة: بس localhost (الموقع على منفذ 8081 والخادم على 3001). في الإنتاج القائمة إجبارية (config.ts).
  await app.register(cors, {
    origin: config.corsOrigins.length ? config.corsOrigins : /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["authorization", "content-type", CSRF_HEADER],
  });
  await app.register(cookie);

  // نعرف مين المستخدم من أول الطلب (رمز Bearer من التطبيق، أو كوكي من الموقع)، عشان حد الطلبات
  // ينحسب لكل مستخدم. والمسارات تتحقق من الصلاحيات بعدها (http.ts).
  //
  // حماية CSRF: أي طلب يغيّر شي ويعتمد على الكوكي لازم يحمل الرأس X-Requested-With: mazood.
  // المتصفح ما يسمح لموقع ثاني يرسل رأس خاص لخادمنا بدون موافقة CORS، والكوكي نفسه SameSite=Strict.
  // رمز Bearer ما يحتاجه: المتصفح ما يرسله تلقائيًا، فما ينسرق بهذي الطريقة.
  app.addHook("onRequest", async (req) => {
    const found = readSessionToken(req);
    if (!found) return;
    const user = await sessionUserByToken(ctx.db, found.token, ctx.now());
    if (!user) return;
    if (found.via === "cookie" && !SAFE_METHODS.has(req.method) && req.headers[CSRF_HEADER] !== CSRF_VALUE) {
      throw new ApiError(403, "csrf");
    }
    req.user = user;
    req.token = found.token;
  });

  // حد عام: **لكل مستخدم** إذا كان داخل، ولكل IP قبل الدخول. موظفين المصنع غالبًا يطلعون للإنترنت
  // من نفس العنوان، فلو حسبنا بالعنوان بس انحجبوا مع بعض. مسارات الدخول لها حد أضيق (routes/auth.ts).
  await app.register(rateLimit, {
    global: true,
    max: ctx.strictRateLimits ? 120 : 100_000,
    timeWindow: "1 minute",
    hook: "preHandler",
    keyGenerator: (req) => (req.user ? `user:${req.user.id}` : `ip:${req.ip}`),
  });
  await app.register(multipart, { limits: { fileSize: UPLOAD_MAX_BYTES, files: 1 } });

  app.addHook("onSend", async (req, reply) => {
    reply.header("x-request-id", req.id);
    reply.header("x-content-type-options", "nosniff");
    reply.header("cache-control", "no-store");
    reply.header("referrer-policy", "no-referrer");
    // الخادم يرجّع JSON وملفات بس: ما ينفتح داخل إطار في موقع ثاني (الفحص الأمني).
    reply.header("x-frame-options", "DENY");
    // في الإنتاج: المتصفح يكلّم الخادم بـ HTTPS بس لمدة سنة، حتى لو أحد كتب http.
    if (config.env === "production") reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
  });

  app.setErrorHandler(async (err: unknown, req, reply) => {
    if (err instanceof ApiError) return reply.status(err.status).send({ error: { code: err.code, ...err.extra } });
    // انتقال حالة مو في جدول الانتقالات (packages/shared/src/order-flow.ts): غالبًا الحالة تغيّرت قبل لحظة.
    if (err instanceof OrderFlowError) return reply.status(409).send({ error: { code: "invalid_transition", from: err.from } });
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: { code: "validation", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      });
    }
    const e = err as { statusCode?: number; code?: string };
    if (e.statusCode === 429) return reply.status(429).send({ error: { code: "rate_limited" } });
    if (e.code === "FST_REQ_FILE_TOO_LARGE") return reply.status(413).send({ error: { code: "file_too_large" } });
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: { code: "bad_request" } });
    // خطأ ما توقعناه: نكتبه في السجل وفي جدول الأخطاء (نظيف من البيانات الشخصية، error-log.ts)،
    // ونرجّع للعميل الرقم المرجعي بس، بدون أي تفاصيل داخلية.
    const thrown = describeThrown(err);
    req.log.error({ err: cleanError(thrown) }, "unhandled error");
    await recordError(
      ctx.db,
      {
        source: "server",
        ...thrown,
        route: `${req.method} ${req.routeOptions?.url ?? "(unknown)"}`,
        requestId: req.id,
        userId: req.user?.id ?? null,
        userRole: req.user ? (req.user.staffRole ?? req.user.role) : null,
      },
      ctx.now(),
    );
    return reply.status(500).send({ error: { code: "internal", ref: req.id } });
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: { code: "not_found" } }));

  // /health: الخادم شغال (للاستضافة تعرف تعيد تشغيله). /health/ready: يقدر يخدم فعلًا (قاعدة البيانات ترد).
  app.get("/health", async () => ({ ok: true }));
  // معلومات عامة للواجهة: هل هذي بيئة التدريب؟ (تعرض الشريط «بيئة تدريب: البيانات وهمية»).
  app.get("/v1/meta", async () => ({ env: config.mazoodEnv }));
  app.get("/health/ready", async (_req, reply) => {
    try {
      await ctx.db.query("SELECT 1");
      return { ok: true };
    } catch {
      return reply.status(503).send({ ok: false });
    }
  });

  const guards = makeGuards(ctx);
  authRoutes(app, ctx, guards);
  inviteRoutes(app, ctx, guards);
  factoryRoutes(app, ctx, guards);
  providerRoutes(app, ctx, guards);
  offerRoutes(app, ctx, guards);
  executionRoutes(app, ctx, guards);
  requestPhotoRoutes(app, ctx, guards);
  cancellationRoutes(app, ctx, guards);
  adminRoutes(app, ctx, guards);
  customerAdminRoutes(app, ctx, guards);
  platformAdminRoutes(app, ctx, guards);
  marketRoutes(app, ctx, guards);
  marketAdminRoutes(app, ctx, guards);
  notificationRoutes(app, ctx, guards);
  dealRoomRoutes(app, ctx, guards);
  accountRoutes(app, ctx, guards);
  errorRoutes(app, ctx, guards);
  phase6AdminRoutes(app, ctx, guards);
  ownerRoutes(app, ctx, guards);
  ownerPhase7Routes(app, ctx, guards);
  return app;
}
