// مسارات المرحلة ٦ (القرار ٧٧، docs/plans/phase-6.md):
//  أ) تذاكر الدعم: «اكتب لنا» للعميل والمزوّد، و«تذاكر الدعم» في اللوحة.
//  ب) «الطلبات» في اللوحة: بحث وتفاصيل وملاحظات داخلية وإلغاء قبل البدء.
//  ج) التصدير لـ Excel.
//  د) تعديل الأسئلة الشائعة ونصوص التنبيهات.
// المنطق نفسه في الملفات support.ts وadmin-requests.ts وexports.ts وcontent.ts، وهنا بس الصلاحيات والتحقق.
import {
  adminRequestListQuery,
  adminRequestNoteBody,
  adminTicketListQuery,
  can,
  createTicketBody,
  FAQ_AUDIENCES,
  faqItemBody,
  faqOrderBody,
  messageTemplateBody,
  NOTIFICATION_EVENT_IDS,
  staffCancelBody,
  staffTicketMessageBody,
  ticketMessageBody,
  type NotificationEvent,
} from "@mazood/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { addRequestNote, adminRequestDetails, adminRequestList, staffCancelRequest } from "../admin-requests.ts";
import { audit } from "../audit.ts";
import { adminFaq, adminTemplates, createFaq, deleteFaq, publicFaq, reorderFaq, resetTemplate, setTemplate, updateFaq } from "../content.ts";
import { ApiError } from "../errors.ts";
import { buildExport, EXPORTS } from "../exports.ts";
import { actorOf, parse, type Ctx, type Guards } from "../http.ts";
import { addCustomerMessage, addStaffMessage, adminTicket, adminTicketList, closeTicket, createTicket, ownTicket, ownTickets } from "../support.ts";
import { buildXlsx, XLSX_MIME } from "../xlsx.ts";
import { uuidParam } from "./execution.ts";

const eventParam = (req: FastifyRequest): NotificationEvent => {
  const v = (req.params as { event: string }).event;
  if (!(NOTIFICATION_EVENT_IDS as string[]).includes(v)) throw new ApiError(404, "not_found");
  return v as NotificationEvent;
};

/** اسم الملف: بالإنجليزي عشان يشتغل في كل المتصفحات، مع التاريخ (mazood-requests-2026-12-07.xlsx). */
const exportFileName = (table: string, now: Date) => `mazood-${table}-${new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10)}.xlsx`;

export function phase6AdminRoutes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  const { db } = ctx;
  const limit = (max: number, timeWindow: string) => ({ config: { rateLimit: { max: ctx.strictRateLimits ? max : 100_000, timeWindow } } });

  // ───────── أ) تذاكر الدعم: العميل والمزوّد ─────────

  const customer = async (req: FastifyRequest) => {
    const user = await g.authenticate(req);
    if (user.role !== "factory" && user.role !== "provider") throw new ApiError(403, "forbidden");
    return user;
  };

  app.post("/v1/support/tickets", limit(10, "10 minutes"), async (req, reply) => {
    const user = await customer(req);
    const ticket = await createTicket(db, user, parse(createTicketBody, req.body), ctx.now());
    reply.code(201);
    return { ticket };
  });

  app.get("/v1/support/tickets", async (req) => {
    const user = await customer(req);
    return { tickets: await ownTickets(db, user.id) };
  });

  app.get("/v1/support/tickets/:id", async (req) => {
    const user = await customer(req);
    return ownTicket(db, user.id, uuidParam(req, "id"));
  });

  app.post("/v1/support/tickets/:id/messages", limit(20, "10 minutes"), async (req) => {
    const user = await customer(req);
    const id = uuidParam(req, "id");
    await addCustomerMessage(db, user, id, parse(ticketMessageBody, req.body).body, ctx.now());
    return ownTicket(db, user.id, id);
  });

  // ───────── أ) تذاكر الدعم: اللوحة ─────────

  app.get("/v1/admin/tickets", async (req) => {
    await g.requireStaff(req, "support.tickets");
    const { status } = parse(adminTicketListQuery, req.query);
    return { tickets: await adminTicketList(db, status ?? "open", ctx.now()) };
  });

  app.get("/v1/admin/tickets/:id", async (req) => {
    const u = await g.requireStaff(req, "support.tickets");
    return adminTicket(db, uuidParam(req, "id"), { showPhone: can(u.staffRole, "customers.view", u.perms) }, ctx.now());
  });

  app.post("/v1/admin/tickets/:id/messages", async (req) => {
    const u = await g.requireStaff(req, "support.tickets");
    const id = uuidParam(req, "id");
    const body = parse(staffTicketMessageBody, req.body);
    await addStaffMessage(db, u, id, body.body, body.internal, ctx.now());
    return adminTicket(db, id, { showPhone: can(u.staffRole, "customers.view", u.perms) }, ctx.now());
  });

  app.post("/v1/admin/tickets/:id/close", async (req) => {
    const u = await g.requireStaff(req, "support.tickets");
    const id = uuidParam(req, "id");
    await closeTicket(db, u, id, ctx.now());
    return adminTicket(db, id, { showPhone: can(u.staffRole, "customers.view", u.perms) }, ctx.now());
  });

  // ───────── ب) الطلبات في اللوحة ─────────

  app.get("/v1/admin/requests", async (req) => {
    await g.requireStaff(req, "requests.view");
    return { requests: await adminRequestList(db, parse(adminRequestListQuery, req.query), ctx.now()) };
  });

  app.get("/v1/admin/requests/:id", async (req) => {
    const u = await g.requireStaff(req, "requests.view");
    return adminRequestDetails(db, uuidParam(req, "id"), ctx.now(), { canCancel: can(u.staffRole, "requests.cancel", u.perms) });
  });

  app.post("/v1/admin/requests/:id/notes", async (req) => {
    const u = await g.requireStaff(req, "requests.view");
    const id = uuidParam(req, "id");
    await addRequestNote(db, u, id, parse(adminRequestNoteBody, req.body).body, ctx.now());
    return adminRequestDetails(db, id, ctx.now(), { canCancel: can(u.staffRole, "requests.cancel", u.perms) });
  });

  app.post("/v1/admin/requests/:id/cancel", async (req) => {
    const u = await g.requireStaff(req, "requests.cancel");
    const id = uuidParam(req, "id");
    await staffCancelRequest(db, u, id, parse(staffCancelBody, req.body).reason, ctx.now());
    return adminRequestDetails(db, id, ctx.now(), { canCancel: true });
  });

  // ───────── ج) التصدير لـ Excel ─────────

  /** الجداول اللي يقدر الموظف يصدّرها (عشان الواجهة تعرض الزر بس لمين يقدر). */
  app.get("/v1/admin/export", async (req) => {
    const u = await g.requireStaff(req);
    return {
      tables: Object.entries(EXPORTS)
        .filter(([, d]) => can(u.staffRole, d.permission, u.perms))
        .map(([id, d]) => ({ id, title: d.title })),
    };
  });

  app.get("/v1/admin/export/:table", limit(30, "10 minutes"), async (req, reply) => {
    const u = await g.requireStaff(req);
    const table = (req.params as { table: string }).table;
    const now = ctx.now();
    const { sheet } = await buildExport(db, table, u, req.query, now);
    const file = buildXlsx(sheet);
    // الملف يطلع برا المنصة: ينكتب مين صدّر وش وبأي تصفية وكم صف.
    await audit(db, actorOf(u), "export.downloaded", { type: "export", id: table }, { filters: req.query ?? {}, rows: sheet.rows.length });
    reply
      .header("content-type", XLSX_MIME)
      .header("content-disposition", `attachment; filename="${exportFileName(table, now)}"`)
      .header("cache-control", "no-store");
    return reply.send(file);
  });

  // ───────── د) المحتوى ─────────

  // عامة: صفحة «مساعدة» تقرأها حتى قبل الدخول.
  app.get("/v1/faq", async () => ({ faq: await publicFaq(db) }));

  app.get("/v1/admin/content/faq", async (req) => {
    await g.requireStaff(req, "content.manage");
    return { items: await adminFaq(db), audiences: FAQ_AUDIENCES };
  });

  app.post("/v1/admin/content/faq", async (req, reply) => {
    const u = await g.requireStaff(req, "content.manage");
    const item = await createFaq(db, u, parse(faqItemBody, req.body));
    reply.code(201);
    return { item };
  });

  app.put("/v1/admin/content/faq/order", async (req) => {
    const u = await g.requireStaff(req, "content.manage");
    const body = parse(faqOrderBody, req.body);
    await reorderFaq(db, u, body.audience, body.ids);
    return { items: await adminFaq(db) };
  });

  app.put("/v1/admin/content/faq/:id", async (req) => {
    const u = await g.requireStaff(req, "content.manage");
    return { item: await updateFaq(db, u, uuidParam(req, "id"), parse(faqItemBody, req.body)) };
  });

  app.delete("/v1/admin/content/faq/:id", async (req) => {
    const u = await g.requireStaff(req, "content.manage");
    await deleteFaq(db, u, uuidParam(req, "id"));
    return { ok: true };
  });

  app.get("/v1/admin/content/templates", async (req) => {
    await g.requireStaff(req, "content.manage");
    return { templates: await adminTemplates(db) };
  });

  app.put("/v1/admin/content/templates/:event", async (req) => {
    const u = await g.requireStaff(req, "content.manage");
    await setTemplate(db, u, eventParam(req), parse(messageTemplateBody, req.body));
    return { templates: await adminTemplates(db) };
  });

  app.delete("/v1/admin/content/templates/:event", async (req) => {
    const u = await g.requireStaff(req, "content.manage");
    await resetTemplate(db, u, eventParam(req));
    return { templates: await adminTemplates(db) };
  });
}
