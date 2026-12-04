// الأخطاء (القرار ٧٣):
//  - POST /v1/client-errors: الشاشة تبلّغ عن خطأ صار فيها. مفتوح قبل الدخول بعد (الخطأ ممكن يصير في
//    شاشة الدخول نفسها)، وعليه حد طلبات ضيق عشان ما ينملي الجدول.
//  - GET /v1/admin/errors: الأخطاء مجمّعة للمدير العام والمالك (صلاحية errors.view).
import { clientErrorBody } from "@mazood/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { errorGroups, recordError } from "../error-log.ts";
import { parse, type Ctx, type Guards } from "../http.ts";

const listQuery = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d) => [1, 7, 30, 90].includes(d))
    .default(7),
  ref: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{6,12}$/)
    .optional(),
});

export function errorRoutes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  app.post("/v1/client-errors", { config: { rateLimit: { max: ctx.strictRateLimits ? 10 : 100_000, timeWindow: "1 minute" } } }, async (req, reply) => {
    const b = parse(clientErrorBody, req.body);
    await recordError(
      ctx.db,
      {
        source: "client",
        name: b.name,
        message: b.message,
        stack: b.stack,
        route: b.route,
        platform: b.platform,
        appVersion: b.appVersion,
        userId: req.user?.id ?? null,
        userRole: req.user ? (req.user.staffRole ?? req.user.role) : null,
      },
      ctx.now(),
    );
    return reply.status(204).send();
  });

  app.get("/v1/admin/errors", async (req) => {
    await g.requireStaff(req, "errors.view");
    const q = parse(listQuery, req.query);
    const since = new Date(ctx.now().getTime() - q.days * 86400_000);
    return { days: q.days, groups: await errorGroups(ctx.db, { since, ref: q.ref ?? null }) };
  });
}
