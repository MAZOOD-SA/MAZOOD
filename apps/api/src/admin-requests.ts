// شاشة «الطلبات» في اللوحة (المرحلة ٦، القرار ٧٧، docs/plans/phase-6.md القسم ب).
// خدمة العملاء تدوّر أي طلب لما يتصل عميل، وتشوف وش صار فيه، وتكتب ملاحظات داخلية للفريق.
// والمدير العام والمالك يلغون طلب قبل ما يبدأ المزوّد (نفس فترة الإلغاء المجاني)، بسبب يوصل للطرفين.
// بعد البدء ما ينلغي من هنا: الطريق بلاغ وقرار (handle-dispute.md). الاسترجاع المالي مع المرحلة ٥.
import { canTransition, nextStatus, type AdminRequestListQuery, type RequestStatus } from "@mazood/shared";
import type { SessionUser } from "./auth.ts";
import { audit } from "./audit.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { setRequestStatus } from "./execution.ts";
import { actorOf } from "./http.ts";
import { customerUsers, notify, providerUser } from "./notify.ts";
import { effectiveStatus, orderEvent } from "./orders.ts";
import { titleOf } from "./reminders.ts";

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/** «من» و«إلى» بتاريخ الرياض: من بداية اليوم الأول لنهاية اليوم الأخير. */
const riyadhDayStart = (day: string) => new Date(`${day}T00:00:00+03:00`);

export type AdminRequestRow = {
  id: string;
  category: string;
  typeId: string;
  title: string;
  status: RequestStatus;
  createdAt: string;
  cityId: string;
  factoryName: string | null;
  offers: number;
  providerName: string | null;
  priceHalalas: number | null;
};

export async function adminRequestList(db: Db, q: AdminRequestListQuery, now: Date, limit = 200): Promise<AdminRequestRow[]> {
  const search = q.q?.trim() || null;
  // رقم الطلب: أول حروفه (مثل اللي يظهر للعميل) أو كامل. غير كذا: اسم العميل.
  const idPrefix = search && /^[0-9a-f-]{4,36}$/i.test(search) ? `${search.toLowerCase()}%` : null;
  const rows = await db.query<{
    id: string;
    category: string;
    type_id: string;
    details: string;
    status: string;
    expires_at: Date;
    created_at: Date;
    city_id: string;
    factory_name: string | null;
    offers: number;
    provider_name: string | null;
    price_halalas: string | null;
  }>(
    `SELECT r.id, r.category, r.type_id, r.details, r.status, r.expires_at, r.created_at, r.city_id, f.name AS factory_name,
            (SELECT count(*)::int FROM offers o WHERE o.request_id = r.id) AS offers,
            lo.trade_name AS provider_name, lo.price_halalas::text AS price_halalas
       FROM requests r
       JOIN factories f ON f.id = r.factory_id
       LEFT JOIN LATERAL (
         SELECT p.trade_name, o.price_halalas FROM orders o JOIN providers p ON p.id = o.provider_id
          WHERE o.request_id = r.id ORDER BY o.accepted_at DESC LIMIT 1
       ) lo ON true
      WHERE ($1::text IS NULL OR ($2::text IS NOT NULL AND r.id::text LIKE $2::text) OR f.name ILIKE '%' || $1::text || '%')
        AND ($3::text IS NULL OR r.category = $3::text)
        AND ($4::timestamptz IS NULL OR r.created_at >= $4::timestamptz)
        AND ($5::timestamptz IS NULL OR r.created_at < $5::timestamptz)
      ORDER BY r.created_at DESC
      LIMIT $6`,
    [
      search,
      idPrefix,
      q.category ?? null,
      q.from ? riyadhDayStart(q.from) : null,
      q.to ? new Date(riyadhDayStart(q.to).getTime() + 24 * 3600_000) : null,
      // الحالة تنحسب بعد القراءة (الطلب المفتوح اللي عدّت مدته «منتهي» حتى قبل ما تثبّته المهمة)، فنجيب أكثر ونصفّي.
      q.status ? limit * 5 : limit,
    ],
  );
  return rows
    .map((r) => ({
      id: r.id,
      category: r.category,
      typeId: r.type_id,
      title: titleOf(r.details),
      status: effectiveStatus(r, now),
      createdAt: iso(r.created_at)!,
      cityId: r.city_id,
      factoryName: r.factory_name,
      offers: r.offers,
      providerName: r.provider_name,
      priceHalalas: r.price_halalas === null ? null : Number(r.price_halalas),
    }))
    .filter((r) => !q.status || r.status === q.status)
    .slice(0, limit);
}

export async function adminRequestDetails(db: Db, id: string, now: Date, opts: { canCancel: boolean }) {
  const [r] = await db.query<{
    id: string;
    category: string;
    type_id: string;
    details: string;
    location: string;
    area: string | null;
    city_id: string;
    needed_when: string;
    status: string;
    expires_at: Date;
    created_at: Date;
    requirements: string[];
    factory_id: string;
    factory_name: string | null;
    factory_kind: string | null;
  }>(
    `SELECT r.id, r.category, r.type_id, r.details, r.location, r.area, r.city_id, r.needed_when, r.status, r.expires_at, r.created_at,
            r.requirements, r.factory_id, f.name AS factory_name, f.kind AS factory_kind
       FROM requests r JOIN factories f ON f.id = r.factory_id WHERE r.id = $1`,
    [id],
  );
  if (!r) throw new ApiError(404, "not_found");
  const status = effectiveStatus(r, now);
  const offers = await db.query<{ id: string; provider_name: string; price_halalas: string; status: string; created_at: Date }>(
    `SELECT o.id, p.trade_name AS provider_name, o.price_halalas::text AS price_halalas, o.status, o.created_at
       FROM offers o JOIN providers p ON p.id = o.provider_id WHERE o.request_id = $1 ORDER BY o.created_at`,
    [id],
  );
  const orders = await db.query<{ provider_name: string; price_halalas: string; state: string; accepted_at: Date; started_at: Date | null }>(
    `SELECT p.trade_name AS provider_name, o.price_halalas::text AS price_halalas, o.state, o.accepted_at, o.started_at
       FROM orders o JOIN providers p ON p.id = o.provider_id WHERE o.request_id = $1 ORDER BY o.accepted_at DESC`,
    [id],
  );
  const disputes = await db.query<{ id: string; number: number; status: string }>(
    "SELECT id, number::int AS number, status FROM disputes WHERE request_id = $1 ORDER BY opened_at",
    [id],
  );
  const tickets = await db.query<{ id: string; number: number; status: string }>(
    "SELECT id, number::int AS number, status FROM support_tickets WHERE request_id = $1 ORDER BY created_at",
    [id],
  );
  const notes = await db.query<{ by: string; body: string; at: Date }>(
    `SELECT author_role AS "by", body, created_at AS "at" FROM request_admin_notes WHERE request_id = $1 ORDER BY created_at, id`,
    [id],
  );
  const timeline = await db.query<{ at: Date; by: string; event: string }>(
    `SELECT at, actor_role AS "by", event FROM order_events WHERE request_id = $1 ORDER BY at, id`,
    [id],
  );
  return {
    request: {
      id: r.id,
      category: r.category,
      typeId: r.type_id,
      details: r.details,
      location: r.location,
      area: r.area,
      cityId: r.city_id,
      neededWhen: r.needed_when,
      status,
      createdAt: iso(r.created_at)!,
      expiresAt: iso(r.expires_at)!,
      requirements: r.requirements ?? [],
      factory: { id: r.factory_id, name: r.factory_name, kind: r.factory_kind },
    },
    offers: offers.map((o) => ({
      id: o.id,
      providerName: o.provider_name,
      priceHalalas: Number(o.price_halalas),
      status: o.status,
      createdAt: iso(o.created_at)!,
    })),
    orders: orders.map((o) => ({
      providerName: o.provider_name,
      priceHalalas: Number(o.price_halalas),
      state: o.state,
      acceptedAt: iso(o.accepted_at)!,
      startedAt: iso(o.started_at),
    })),
    disputes,
    tickets,
    notes: notes.map((n) => ({ by: n.by, body: n.body, at: iso(n.at)! })),
    timeline: timeline.map((e) => ({ at: iso(e.at)!, by: e.by, event: e.event })),
    /** الزر يطلع بس لو الموظف عنده الصلاحية والطلب في فترة الإلغاء (قبل ما يبدأ المزوّد). */
    canCancel: opts.canCancel && canTransition(status, "staff_cancel", "staff"),
  };
}

export async function addRequestNote(db: Db, staff: SessionUser, requestId: string, body: string, now: Date) {
  const [r] = await db.query("SELECT 1 FROM requests WHERE id = $1", [requestId]);
  if (!r) throw new ApiError(404, "not_found");
  await db.query("INSERT INTO request_admin_notes (request_id, author_id, author_role, body, created_at) VALUES ($1,$2,$3,$4,$5)", [
    requestId,
    staff.id,
    staff.staffRole ?? "staff",
    body,
    now,
  ]);
  await audit(db, actorOf(staff), "request.note", { type: "request", id: requestId }, {});
}

/**
 * إلغاء من اللوحة: نفس اللي يصير لما يلغي العميل قبل البدء (العروض الفعّالة تنرفض، والترشيح ينسحب،
 * والطلب المنفّذ ينقفل)، بدون رسوم. والسبب ينكتب في الخط الزمني وسجل الإجراءات، ويوصل تنبيه للعميل
 * وللمزوّد المقبول وللمزوّدين اللي عروضهم كانت فعّالة.
 */
export async function staffCancelRequest(db: Db, staff: SessionUser, requestId: string, reason: string, now: Date) {
  await db.tx(async (t) => {
    const [r] = await t.query<{ id: string; status: string; expires_at: Date; details: string; factory_id: string }>(
      "SELECT id, status, expires_at, details, factory_id FROM requests WHERE id = $1 FOR UPDATE",
      [requestId],
    );
    if (!r) throw new ApiError(404, "not_found");
    let to: RequestStatus;
    try {
      to = nextStatus(effectiveStatus(r, now), "staff_cancel", "staff");
    } catch {
      throw new ApiError(409, "request_not_cancellable");
    }
    await setRequestStatus(t, requestId, to, now);
    const offered = await t.query<{ provider_id: string }>(
      "UPDATE offers SET status='rejected', rejected_reason='request_closed', updated_at=$2 WHERE request_id=$1 AND status='active' RETURNING provider_id",
      [requestId, now],
    );
    await t.query("UPDATE approvals_internal SET decision='withdrawn', decided_by=$2, decided_at=$3 WHERE request_id=$1 AND decision IS NULL", [
      requestId,
      staff.id,
      now,
    ]);
    const [order] = await t.query<{ id: string; provider_id: string }>(
      "UPDATE orders SET state='closed', cancelled_at=$2 WHERE request_id=$1 AND state='open' RETURNING id, provider_id",
      [requestId, now],
    );
    await orderEvent(t, {
      requestId,
      orderId: order?.id,
      at: now,
      actor: { id: staff.id, role: "staff" },
      event: "cancelled",
      details: { byStaff: true, reason },
    });
    await audit(t, actorOf(staff), "request.cancelled_by_staff", { type: "request", id: requestId }, { reason });
    const providerIds = [...new Set([...offered.map((o) => o.provider_id), ...(order ? [order.provider_id] : [])])];
    const users = [...(await customerUsers(t, r.factory_id)), ...(await Promise.all(providerIds.map((p) => providerUser(t, p))))];
    await notify(t, users, "request_cancelled_by_staff", { title: titleOf(r.details) }, now, `staff_cancel:${requestId}`);
  });
}
