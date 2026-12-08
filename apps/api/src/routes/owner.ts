// مسارات لوحة المالك و«بانتظار قرارك» (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم أ وب).
// المنطق في owner.ts، وهنا الصلاحيات والتحقق بس.
//
//   GET  /v1/admin/owner                       لوحة المالك كاملة (owner.dashboard: للمالك بس، مقفولة)
//   POST /v1/admin/owner/approvals/:id/decide  وافق أو ارفض (الرفض بسبب)
//   POST /v1/admin/approvals/commission        المدير العام يقترح عمولة جديدة مع السبب (settings.manage)
import { commissionProposalBody, ownerDecisionBody } from "@mazood/shared";
import type { FastifyInstance } from "fastify";
import { parse, type Ctx, type Guards } from "../http.ts";
import { decideApproval, ownerDashboard, proposeCommission } from "../owner.ts";
import { uuidParam } from "./execution.ts";

export function ownerRoutes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  const { db } = ctx;
  const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max: ctx.strictRateLimits ? max : 100_000, timeWindow } } });

  app.get("/v1/admin/owner", async (req) => {
    await g.requireStaff(req, "owner.dashboard");
    return ownerDashboard(db, ctx.now());
  });

  app.post("/v1/admin/owner/approvals/:id/decide", async (req) => {
    const u = await g.requireStaff(req, "owner.dashboard");
    return { approval: await decideApproval(db, u, uuidParam(req, "id"), parse(ownerDecisionBody, req.body), ctx.now()) };
  });

  app.post("/v1/admin/approvals/commission", limit(10, "1 hour"), async (req, reply) => {
    const u = await g.requireStaff(req, "settings.manage");
    const approval = await proposeCommission(db, u, parse(commissionProposalBody, req.body), ctx.now());
    reply.code(201);
    return { approval };
  });
}
