// روابط الدعوة (القرار ٦٦):
//
//   POST /v1/invites/:code/open            أي أحد: فتح الرابط. يرجّع نوعه (ويزيد «انفتح»). الموقوف أو الغلط 404
//   GET  /v1/factory/provider-invite       مدير حساب العميل: رابط «ادعُ مزوّدك» (ينشئه أول مرة) وأرقامه
//   GET  /v1/admin/invites                 invites.manage: كل الروابط وأرقامها لكل مصدر
//   POST /v1/admin/invites                 invites.manage: رابط جديد { kind, source }
//   POST /v1/admin/invites/:id/revoke      invites.manage: إيقاف رابط (اللي سجّلوا منه يبقون)
import { createInviteBody, inviteCodeSchema, uuidSchema } from "@mazood/shared";
import type { FastifyInstance } from "fastify";
import { audit } from "../audit.ts";
import { ApiError } from "../errors.ts";
import { actorOf, parse, type Ctx, type Guards } from "../http.ts";
import { createInvite, inviteCounts, inviteView, type InviteLinkRow } from "../invites.ts";

/** وصف مصدر روابط المصانع لمزوّدينهم (ثابت: ما فيه اسم المصنع). */
export const FACTORY_INVITE_SOURCE = "دعوة من عميل";

export function inviteRoutes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  const limit = (max: number) => ({ config: { rateLimit: { max: ctx.strictRateLimits ? max : 100_000, timeWindow: "10 minutes" } } });

  app.post("/v1/invites/:code/open", limit(30), async (req) => {
    const parsed = inviteCodeSchema.safeParse((req.params as { code: string }).code);
    if (!parsed.success) throw new ApiError(404, "invite_invalid");
    const rows = await ctx.db.query<InviteLinkRow & { factory_name: string | null }>(
      `UPDATE invite_links l SET opens = opens + 1
        WHERE l.code = $1 AND l.revoked_at IS NULL
        RETURNING l.*, (SELECT name FROM factories f WHERE f.id = l.factory_id) AS factory_name`,
      [parsed.data],
    );
    const l = rows[0];
    if (!l) throw new ApiError(404, "invite_invalid");
    // اسم المصنع اللي دعا المزوّد يظهر له («مصنع X دعاك»): المصنع هو اللي أرسل الرابط بنفسه.
    return { invite: { kind: l.kind, fromFactory: l.factory_name } };
  });

  app.get("/v1/factory/provider-invite", async (req) => {
    const { user, factoryId, factoryRole } = await g.requireFactory(req);
    if (factoryRole !== "manager") throw new ApiError(403, "forbidden");
    const existing = await ctx.db.query<InviteLinkRow>("SELECT * FROM invite_links WHERE factory_id = $1 AND kind = 'provider' AND revoked_at IS NULL", [
      factoryId,
    ]);
    let link = existing[0];
    if (!link) {
      try {
        link = await createInvite(ctx.db, { kind: "provider", source: FACTORY_INVITE_SOURCE, createdBy: user.id, factoryId });
        await audit(ctx.db, actorOf(user), "invite.create", { type: "invite_link", id: link.id }, { kind: "provider", byFactory: true });
      } catch (e) {
        // طلبين بنفس اللحظة: الفهرس الفريد يسمح برابط واحد، فنرجّع اللي انكتب.
        const again = await ctx.db.query<InviteLinkRow>("SELECT * FROM invite_links WHERE factory_id = $1 AND kind = 'provider' AND revoked_at IS NULL", [
          factoryId,
        ]);
        if (!again[0]) throw e;
        link = again[0];
      }
    }
    const counts = await inviteCounts(ctx.db, [link.id]);
    return { invite: inviteView(link, counts.get(link.id)) };
  });

  app.get("/v1/admin/invites", async (req) => {
    await g.requireStaff(req, "invites.manage");
    const rows = await ctx.db.query<InviteLinkRow & { factory_name: string | null }>(
      `SELECT l.*, f.name AS factory_name FROM invite_links l LEFT JOIN factories f ON f.id = l.factory_id
        ORDER BY (l.revoked_at IS NULL) DESC, l.created_at DESC LIMIT 500`,
    );
    const counts = await inviteCounts(
      ctx.db,
      rows.map((r) => r.id),
    );
    const invites = rows.map((r) => inviteView(r, counts.get(r.id), r.factory_name));
    // المجموع لكل مصدر: روابط المصانع كلها تحت مصدر واحد.
    const bySource = new Map<string, { source: string; kind: string; links: number; opens: number; signups: number; activated: number }>();
    for (const i of invites) {
      const key = `${i.kind}:${i.source}`;
      const s = bySource.get(key) ?? { source: i.source, kind: i.kind, links: 0, opens: 0, signups: 0, activated: 0 };
      s.links += 1;
      s.opens += i.counts.opens;
      s.signups += i.counts.signups;
      s.activated += i.counts.activated;
      bySource.set(key, s);
    }
    return { invites, sources: [...bySource.values()] };
  });

  app.post("/v1/admin/invites", async (req, reply) => {
    const staff = await g.requireStaff(req, "invites.manage");
    const body = parse(createInviteBody, req.body);
    const link = await createInvite(ctx.db, { kind: body.kind, source: body.source, createdBy: staff.id });
    await audit(ctx.db, actorOf(staff), "invite.create", { type: "invite_link", id: link.id }, { kind: body.kind, source: body.source });
    return reply.status(201).send({ invite: inviteView(link, undefined) });
  });

  app.post("/v1/admin/invites/:id/revoke", async (req) => {
    const staff = await g.requireStaff(req, "invites.manage");
    const id = (req.params as { id: string }).id;
    if (!uuidSchema.safeParse(id).success) throw new ApiError(404, "not_found");
    const rows = await ctx.db.query<InviteLinkRow>("UPDATE invite_links SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL RETURNING *", [id, ctx.now()]);
    if (!rows[0]) throw new ApiError(404, "not_found");
    await audit(ctx.db, actorOf(staff), "invite.revoke", { type: "invite_link", id });
    const counts = await inviteCounts(ctx.db, [id]);
    return { invite: inviteView(rows[0], counts.get(id)) };
  });
}
