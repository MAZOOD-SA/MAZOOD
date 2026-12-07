// تذاكر الدعم (المرحلة ٦، القرار ٧٧، docs/plans/phase-6.md القسم أ).
// العميل أو المزوّد يكتب لنا من «مساعدة»، وخدمة العملاء ترد من اللوحة («تذاكر الدعم»).
// القواعد: كل مستخدم يشوف تذاكره بس، والملاحظة الداخلية ما توصله أبدًا، و٥ تذاكر جديدة باليوم.
// «مدة أول رد» من فتح التذكرة إلى أول رد ظاهر من الفريق. والهدف بدقائق الدوام (الإعداد ticketResponseMinutes):
// التذكرة اللي عدّته وما رد عليها أحد تطلع «متأخرة»، وينبلّغ المدير العام مرة وحدة.
import { addWorkingMinutes, TICKETS_PER_DAY, type CreateTicketBody, type StaffRole, type TicketStatus, type TicketTopic } from "@mazood/shared";
import type { SessionUser } from "./auth.ts";
import { audit } from "./audit.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";
import { notify } from "./notify.ts";
import { titleOf } from "./reminders.ts";
import { getSettings } from "./settings.ts";

type TicketRow = {
  id: string;
  number: string;
  user_id: string;
  user_role: "factory" | "provider";
  topic: TicketTopic;
  request_id: string | null;
  status: TicketStatus;
  created_at: Date;
  first_response_at: Date | null;
  last_message_at: Date;
  last_message_by: "customer" | "staff";
  closed_at: Date | null;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function ticketSummary(t: TicketRow) {
  return {
    id: t.id,
    number: Number(t.number),
    topic: t.topic,
    requestId: t.request_id,
    status: t.status,
    createdAt: iso(t.created_at)!,
    lastMessageAt: iso(t.last_message_at)!,
    lastMessageBy: t.last_message_by,
  };
}

/** هل الطلب يخص المستخدم؟ العميل: من طلبات منشأته. المزوّد: طلب أرسل عليه عرض. */
async function requestBelongsTo(db: Db, user: SessionUser, requestId: string): Promise<boolean> {
  if (user.role === "factory") {
    if (!user.factoryId) return false;
    return (await db.query("SELECT 1 FROM requests WHERE id=$1 AND factory_id=$2", [requestId, user.factoryId])).length > 0;
  }
  return (
    (await db.query("SELECT 1 FROM offers o JOIN providers p ON p.id = o.provider_id WHERE o.request_id=$1 AND p.user_id=$2", [requestId, user.id])).length > 0
  );
}

// ───────── العميل والمزوّد ─────────

export async function createTicket(db: Db, user: SessionUser, body: CreateTicketBody, now: Date) {
  if (user.role !== "factory" && user.role !== "provider") throw new ApiError(403, "forbidden");
  // طلب مو له يرجع «غير موجود»، مثل باقي المنصة (ما نأكّد إن الطلب موجود أصلًا).
  if (body.requestId && !(await requestBelongsTo(db, user, body.requestId))) throw new ApiError(404, "not_found");
  return db.tx(async (t) => {
    const [{ n }] = await t.query<{ n: number }>("SELECT count(*)::int AS n FROM support_tickets WHERE user_id=$1 AND created_at > $2", [
      user.id,
      new Date(now.getTime() - 24 * 3600_000),
    ]);
    if (n >= TICKETS_PER_DAY) throw new ApiError(429, "tickets_limit");
    const [ticket] = await t.query<TicketRow>(
      `INSERT INTO support_tickets (user_id, user_role, topic, request_id, created_at, updated_at, last_message_at)
       VALUES ($1,$2,$3,$4,$5,$5,$5) RETURNING *`,
      [user.id, user.role, body.topic, body.requestId ?? null, now],
    );
    await t.query("INSERT INTO ticket_messages (ticket_id, author_id, author_role, body, created_at) VALUES ($1,$2,'customer',$3,$4)", [
      ticket.id,
      user.id,
      body.body,
      now,
    ]);
    return ticketSummary(ticket);
  });
}

export async function ownTickets(db: Db, userId: string) {
  const rows = await db.query<TicketRow>("SELECT * FROM support_tickets WHERE user_id=$1 ORDER BY last_message_at DESC LIMIT 100", [userId]);
  return rows.map(ticketSummary);
}

async function ownTicketRow(db: Db, userId: string, id: string): Promise<TicketRow> {
  const [t] = await db.query<TicketRow>("SELECT * FROM support_tickets WHERE id=$1 AND user_id=$2", [id, userId]);
  if (!t) throw new ApiError(404, "not_found");
  return t;
}

export async function ownTicket(db: Db, userId: string, id: string) {
  const t = await ownTicketRow(db, userId, id);
  // الملاحظات الداخلية ما تطلع من هنا أبدًا.
  const messages = await db.query<{ by: "customer" | "staff"; body: string; at: Date }>(
    `SELECT author_role AS "by", body, created_at AS "at" FROM ticket_messages WHERE ticket_id=$1 AND NOT internal ORDER BY created_at, id`,
    [id],
  );
  return { ticket: ticketSummary(t), messages: messages.map((m) => ({ by: m.by, body: m.body, at: iso(m.at)! })) };
}

/** رد العميل. لو التذكرة مقفولة ترجع تنفتح (قيد المعالجة لو رد الفريق قبل، وإلا جديدة). */
export async function addCustomerMessage(db: Db, user: SessionUser, id: string, body: string, now: Date) {
  await db.tx(async (t) => {
    const ticket = await ownTicketRow(t, user.id, id);
    await t.query("INSERT INTO ticket_messages (ticket_id, author_id, author_role, body, created_at) VALUES ($1,$2,'customer',$3,$4)", [
      id,
      user.id,
      body,
      now,
    ]);
    const status: TicketStatus = ticket.status === "closed" ? (ticket.first_response_at ? "in_progress" : "new") : ticket.status;
    await t.query(
      `UPDATE support_tickets SET status=$2, closed_at=NULL, closed_by=NULL,
              last_message_at=$3, last_message_by='customer', updated_at=$3 WHERE id=$1`,
      [id, status, now],
    );
  });
}

// ───────── خدمة العملاء ─────────

/** متى تصير التذكرة متأخرة (أول رد). null = بدون هدف (الإعداد صفر). */
async function dueCalculator(db: Db) {
  const s = await getSettings(db);
  if (s.ticketResponseMinutes === 0) return () => null;
  // إعداد غلط (البداية بعد النهاية): اليوم كله دوام، مثل late-requests.ts.
  const [start, end] = s.workStartHour < s.workEndHour ? [s.workStartHour, s.workEndHour] : [0, 24];
  return (createdAt: Date) => addWorkingMinutes(new Date(createdAt), s.ticketResponseMinutes, start, end);
}

const minutesBetween = (a: Date, b: Date) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000);

type AdminTicketRow = TicketRow & { customer_name: string | null; first_body: string };

const ADMIN_TICKET_SELECT = `
  SELECT t.*,
         CASE WHEN t.user_role = 'provider'
              THEN (SELECT p.trade_name FROM providers p WHERE p.user_id = t.user_id)
              ELSE (SELECT f.name FROM factory_members fm JOIN factories f ON f.id = fm.factory_id WHERE fm.user_id = t.user_id ORDER BY fm.active DESC LIMIT 1)
         END AS customer_name,
         (SELECT m.body FROM ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at, m.id LIMIT 1) AS first_body
    FROM support_tickets t`;

export type AdminTicketFilter = "open" | "all" | TicketStatus;

export async function adminTicketList(db: Db, filter: AdminTicketFilter, now: Date, limit = 300) {
  const due = await dueCalculator(db);
  const rows = await db.query<AdminTicketRow>(
    `${ADMIN_TICKET_SELECT}
      WHERE ($1::text = 'all' OR ($1::text = 'open' AND t.status <> 'closed') OR t.status = $1::text)
      ORDER BY (t.status = 'closed'), (t.status <> 'closed' AND t.last_message_by = 'customer') DESC, t.created_at ASC
      LIMIT $2`,
    [filter, limit],
  );
  return rows.map((t) => adminTicketSummary(t, due(t.created_at), now));
}

function adminTicketSummary(t: AdminTicketRow, dueAt: Date | null, now: Date) {
  return {
    ...ticketSummary(t),
    customerRole: t.user_role,
    customerName: t.customer_name,
    preview: titleOf(t.first_body ?? ""),
    firstResponseAt: iso(t.first_response_at),
    /** دقائق (ساعة الحائط) من الفتح لأول رد. للتذاكر اللي ما انرد عليها: من الفتح للحين. */
    firstResponseMinutes: minutesBetween(t.created_at, t.first_response_at ?? now),
    dueAt: iso(dueAt),
    overdue: !t.first_response_at && t.status !== "closed" && !!dueAt && dueAt <= now,
    awaitingUs: t.status !== "closed" && t.last_message_by === "customer",
    closedAt: iso(t.closed_at),
  };
}

export async function adminTicket(db: Db, id: string, opts: { showPhone: boolean }, now: Date) {
  const [t] = await db.query<AdminTicketRow & { phone: string }>(
    `SELECT x.*, u.phone FROM (${ADMIN_TICKET_SELECT} WHERE t.id = $1) x JOIN users u ON u.id = x.user_id`,
    [id],
  );
  if (!t) throw new ApiError(404, "not_found");
  const due = await dueCalculator(db);
  const messages = await db.query<{ by: "customer" | "staff"; body: string; internal: boolean; at: Date }>(
    `SELECT author_role AS "by", body, internal, created_at AS "at" FROM ticket_messages WHERE ticket_id=$1 ORDER BY created_at, id`,
    [id],
  );
  const [request] = t.request_id
    ? await db.query<{ id: string; category: string; status: string; details: string }>("SELECT id, category, status, details FROM requests WHERE id=$1", [
        t.request_id,
      ])
    : [];
  return {
    ticket: { ...adminTicketSummary(t, due(t.created_at), now), customerPhone: opts.showPhone ? t.phone : null },
    request: request ? { id: request.id, category: request.category, status: request.status, title: titleOf(request.details) } : null,
    messages: messages.map((m) => ({ by: m.by, body: m.body, internal: m.internal, at: iso(m.at)! })),
  };
}

/** رد الفريق أو ملاحظة داخلية. الرد الظاهر: أول رد يثبّت «مدة أول رد»، والتذكرة تصير قيد المعالجة، والعميل ينبلّغ. */
export async function addStaffMessage(db: Db, staff: SessionUser, id: string, body: string, internal: boolean, now: Date) {
  await db.tx(async (t) => {
    const [ticket] = await t.query<TicketRow>("SELECT * FROM support_tickets WHERE id=$1 FOR UPDATE", [id]);
    if (!ticket) throw new ApiError(404, "not_found");
    await t.query("INSERT INTO ticket_messages (ticket_id, author_id, author_role, body, internal, created_at) VALUES ($1,$2,'staff',$3,$4,$5)", [
      id,
      staff.id,
      body,
      internal,
      now,
    ]);
    if (internal) {
      await t.query("UPDATE support_tickets SET updated_at=$2 WHERE id=$1", [id, now]);
    } else {
      await t.query(
        `UPDATE support_tickets SET status='in_progress', closed_at=NULL, closed_by=NULL, first_response_at=COALESCE(first_response_at, $2),
                last_message_at=$2, last_message_by='staff', updated_at=$2 WHERE id=$1`,
        [id, now],
      );
      await notify(t, [ticket.user_id], "ticket_reply", { title: `#${Number(ticket.number)}`, link: { screen: "ticket", id } }, now);
    }
    await audit(t, actorOf(staff), internal ? "ticket.note" : "ticket.replied", { type: "ticket", id }, {});
  });
}

export async function closeTicket(db: Db, staff: SessionUser, id: string, now: Date) {
  await db.tx(async (t) => {
    const [ticket] = await t.query<{ status: string }>("SELECT status FROM support_tickets WHERE id=$1 FOR UPDATE", [id]);
    if (!ticket) throw new ApiError(404, "not_found");
    if (ticket.status === "closed") throw new ApiError(409, "ticket_closed");
    await t.query("UPDATE support_tickets SET status='closed', closed_at=$2, closed_by=$3, updated_at=$2 WHERE id=$1", [id, now, staff.id]);
    await audit(t, actorOf(staff), "ticket.closed", { type: "ticket", id }, {});
  });
}

/** عدد التذاكر اللي تنتظر ردنا (لصفحة «بانتظارك»). */
export async function ticketsAwaiting(db: Db): Promise<number> {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM support_tickets WHERE status <> 'closed' AND last_message_by = 'customer'");
  return n;
}

/**
 * مين ينبلّغ لما تتأخر تذكرة: المدير العام (قرار المالك في خطة المرحلة ٦). لو ما فيه مدير عام فعّال: المالك،
 * عشان التنبيه ما يضيع.
 */
async function overdueRecipients(db: Db): Promise<string[]> {
  const byRole = async (role: StaffRole) =>
    (await db.query<{ user_id: string }>("SELECT user_id FROM staff WHERE active AND role = $1", [role])).map((r) => r.user_id);
  const gm = await byRole("general_manager");
  return gm.length ? gm : byRole("owner");
}

/** المهمة الدورية: كل تذكرة عدّت هدف أول رد بدون رد تنبّه مرة وحدة (dedupe بالتذكرة). يرجّع كم تذكرة. */
export async function alertOverdueTickets(db: Db, now: Date): Promise<number> {
  const due = await dueCalculator(db);
  const rows = await db.query<{ id: string; number: string; created_at: Date }>(
    "SELECT id, number, created_at FROM support_tickets WHERE status = 'new' AND first_response_at IS NULL ORDER BY created_at LIMIT 500",
  );
  const late = rows.filter((r) => {
    const at = due(r.created_at);
    return !!at && at <= now;
  });
  if (!late.length) return 0;
  const to = await overdueRecipients(db);
  for (const r of late) {
    await notify(db, to, "ticket_overdue", { title: `#${Number(r.number)}`, link: { screen: "admin_ticket", id: r.id } }, now, `ticket_overdue:${r.id}`);
  }
  return late.length;
}
