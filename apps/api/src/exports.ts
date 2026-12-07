// التصدير لـ Excel من جداول اللوحة (المرحلة ٦، القرار ٧٧، docs/plans/phase-6.md القسم ج).
// القواعد:
//  - الموظف يصدّر بس الجداول اللي يشوفها (نفس صلاحية الشاشة)، والخادم يفحص.
//  - الملف فيه نفس اللي على الشاشة بنفس التصفية، لين ٥٠٠٠ صف.
//  - رقم الهوية ما يدخل أي ملف. والجوال يطلع بس لمين عنده صلاحية العملاء (customers.view).
//  - كل تصدير ينكتب في سجل الإجراءات (مين صدّر وش ومتى، وكم صف)، لأن الملف يطلع برا المنصة.
import { adminRequestListQuery, adminTicketListQuery, can, type Permission, type PermissionMap, type StaffRole } from "@mazood/shared";
import { z } from "zod";
import { adminRequestList } from "./admin-requests.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { serviceStats } from "./routes/platform-admin.ts";
import { adminTicketList } from "./support.ts";
import type { Cell, Sheet } from "./xlsx.ts";

export const EXPORT_LIMIT = 5000;

// ───────── التسميات بالعربي (الملف يُقرأ برا المنصة) ─────────

const CATEGORY_AR: Record<string, string> = {
  transport: "نقل ومعدات",
  maintenance: "صيانة وحِرف",
  materials: "مواد",
  security: "أمن وسلامة",
  cleaning: "نظافة",
  customs: "تخليص جمركي",
  pest_control: "مكافحة الحشرات والقوارض",
};
const REQUEST_STATUS_AR: Record<string, string> = {
  awaiting_offers: "ينتظر عروض",
  pending_approval: "ينتظر موافقة المدير",
  accepted: "مقبول",
  in_progress: "قيد التنفيذ",
  delivered: "تم التنفيذ",
  completed: "مكتمل",
  expired: "منتهي",
  cancelled: "ملغي",
  disputed: "عليه بلاغ",
};
const TICKET_STATUS_AR: Record<string, string> = { new: "جديدة", in_progress: "قيد المعالجة", closed: "مغلقة" };
const TICKET_TOPIC_AR: Record<string, string> = { account: "حسابي", verification: "التوثيق", request: "طلب", suggestion: "اقتراح", other: "ثاني" };
const ROLE_AR: Record<string, string> = { factory: "عميل", provider: "مزوّد" };
const DISPUTE_REASON_AR: Record<string, string> = {
  quality: "الجودة",
  not_delivered: "ما انسلّم",
  delay: "تأخير",
  price: "السعر",
  conduct: "التعامل",
  other: "سبب ثاني",
  cancellation_declined: "رفض طلب الإلغاء",
  cancellation_no_response: "ما رد على طلب الإلغاء",
};
const PROVIDER_STATUS_AR: Record<string, string> = { draft: "مسودة", pending: "ينتظر التوثيق", verified: "موثّق", rejected: "مرفوض", suspended: "موقوف" };
const CUSTOMER_KIND_AR: Record<string, string> = { business: "منشأة", individual: "فرد" };

const label = (map: Record<string, string>, v: string | null | undefined) => (v ? (map[v] ?? v) : "");
const cats = (list: string[] | null) => (list ?? []).map((c) => label(CATEGORY_AR, c)).join("، ");

/** التاريخ والوقت بتوقيت الرياض، بصيغة يفهمها Excel كنص مرتب (2026-12-07 14:05). */
export function riyadhStamp(d: Date | string | null | undefined): string {
  if (!d) return "";
  return new Date(new Date(d).getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
}
const riyals = (halalas: number | null | undefined) => (halalas === null || halalas === undefined ? null : Math.round(halalas) / 100);
/** الجوال بالصيغة المحلية (05xxxxxxxx). */
const localPhone = (p: string | null | undefined) => (p ? `0${p.slice(4)}` : "");

// ───────── الجداول ─────────

type ExportCtx = { db: Db; now: Date; query: unknown; showPhone: boolean };
type ExportDef = { permission: Permission; title: string; build(c: ExportCtx): Promise<Sheet> };

const noQuery = z.object({}).strict();
const disputesQuery = z.object({ status: z.enum(["open", "closed"]).optional() }).strict();
const providersQuery = z.object({ status: z.enum(["draft", "pending", "verified", "rejected", "suspended"]).optional() }).strict();
const customersQuery = z
  .object({
    kind: z.enum(["business", "individual"]).optional(),
    identity: z.enum(["pending", "verified"]).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export const EXPORTS = {
  requests: {
    permission: "requests.view",
    title: "الطلبات",
    async build({ db, now, query }) {
      const rows = await adminRequestList(db, adminRequestListQuery.parse(query), now, EXPORT_LIMIT);
      return {
        name: "الطلبات",
        columns: [
          { header: "رقم الطلب", width: 12 },
          { header: "القسم" },
          { header: "الطلب", width: 40 },
          { header: "الحالة" },
          { header: "العميل", width: 24 },
          { header: "العروض", width: 10 },
          { header: "المزوّد المقبول", width: 24 },
          { header: "السعر المتفق (ريال)", width: 16 },
          { header: "تاريخ الطلب" },
        ],
        rows: rows.map((r) => [
          r.id.slice(0, 8),
          label(CATEGORY_AR, r.category),
          r.title,
          label(REQUEST_STATUS_AR, r.status),
          r.factoryName,
          r.offers,
          r.providerName,
          riyals(r.priceHalalas),
          riyadhStamp(r.createdAt),
        ]),
      };
    },
  },
  tickets: {
    permission: "support.tickets",
    title: "تذاكر الدعم",
    async build({ db, now, query }) {
      const { status } = adminTicketListQuery.parse(query);
      const rows = await adminTicketList(db, status ?? "open", now, EXPORT_LIMIT);
      return {
        name: "تذاكر الدعم",
        columns: [
          { header: "الرقم", width: 8 },
          { header: "الموضوع" },
          { header: "الحالة" },
          { header: "من", width: 24 },
          { header: "النوع", width: 10 },
          { header: "أول رسالة", width: 40 },
          { header: "تاريخ الفتح" },
          { header: "أول رد" },
          { header: "مدة أول رد (دقيقة)", width: 16 },
          { header: "متأخرة", width: 10 },
          { header: "تاريخ الإغلاق" },
        ],
        rows: rows.map((t) => [
          t.number,
          label(TICKET_TOPIC_AR, t.topic),
          label(TICKET_STATUS_AR, t.status),
          t.customerName,
          label(ROLE_AR, t.customerRole),
          t.preview,
          riyadhStamp(t.createdAt),
          riyadhStamp(t.firstResponseAt),
          t.firstResponseAt ? t.firstResponseMinutes : null,
          t.overdue ? "نعم" : "",
          riyadhStamp(t.closedAt),
        ]),
      };
    },
  },
  disputes: {
    permission: "disputes.manage",
    title: "البلاغات",
    async build({ db, query }) {
      const { status } = disputesQuery.parse(query);
      const rows = await db.query<{
        number: number;
        reason: string;
        status: string;
        resolution: string | null;
        opened_at: Date;
        closed_at: Date | null;
        category: string;
        factory_name: string | null;
        provider_name: string;
      }>(
        `SELECT d.number::int AS number, d.reason, d.status, d.resolution, d.opened_at, d.closed_at, r.category, f.name AS factory_name, p.trade_name AS provider_name
           FROM disputes d JOIN requests r ON r.id = d.request_id JOIN orders o ON o.id = d.order_id
           JOIN factories f ON f.id = o.factory_id JOIN providers p ON p.id = o.provider_id
          WHERE ($1::text IS NULL OR d.status = $1::text)
          ORDER BY d.opened_at DESC LIMIT $2`,
        [status ?? null, EXPORT_LIMIT],
      );
      const RESOLUTION_AR: Record<string, string> = { complete: "اكتمل", cancel: "انلغى", resume: "رجع للتنفيذ" };
      return {
        name: "البلاغات",
        columns: [
          { header: "الرقم", width: 8 },
          { header: "السبب" },
          { header: "الحالة", width: 10 },
          { header: "القرار" },
          { header: "القسم" },
          { header: "العميل", width: 24 },
          { header: "المزوّد", width: 24 },
          { header: "تاريخ الفتح" },
          { header: "تاريخ الإغلاق" },
        ],
        rows: rows.map((d) => [
          d.number,
          label(DISPUTE_REASON_AR, d.reason),
          d.status === "open" ? "مفتوح" : "مغلق",
          label(RESOLUTION_AR, d.resolution),
          label(CATEGORY_AR, d.category),
          d.factory_name,
          d.provider_name,
          riyadhStamp(d.opened_at),
          riyadhStamp(d.closed_at),
        ]),
      };
    },
  },
  customers: {
    permission: "customers.view",
    title: "العملاء",
    async build({ db, query, showPhone }) {
      const q = customersQuery.parse(query);
      // نفس تصفية شاشة العملاء (routes/customers-admin.ts): بالاسم أو جزء من الجوال. بدون رقم الهوية أبدًا (ولا آخر ٤ أرقام).
      const rows = await db.query<{
        kind: string | null;
        name: string | null;
        city_id: string | null;
        identity_verified_at: Date | null;
        created_at: Date;
        request_count: number;
        phone: string | null;
      }>(
        `SELECT f.kind, f.name, f.city_id, f.identity_verified_at, f.created_at,
                (SELECT count(*)::int FROM requests r WHERE r.factory_id = f.id) AS request_count,
                (SELECT u.phone FROM factory_members fm JOIN users u ON u.id = fm.user_id
                  WHERE fm.factory_id = f.id AND fm.role = 'manager' ORDER BY fm.active DESC LIMIT 1) AS phone
           FROM factories f
          WHERE ($1::text IS NULL OR f.kind = $1::text)
            AND ($2::text IS NULL OR (f.kind = 'individual' AND (($2 = 'verified') = (f.identity_verified_at IS NOT NULL))))
            AND ($3::text IS NULL OR f.name ILIKE '%' || $3 || '%'
                 OR EXISTS (SELECT 1 FROM factory_members fm2 JOIN users u2 ON u2.id = fm2.user_id
                             WHERE fm2.factory_id = f.id AND u2.phone LIKE '%' || regexp_replace($3, '[^0-9]', '', 'g') || '%'
                               AND regexp_replace($3, '[^0-9]', '', 'g') <> ''))
          ORDER BY f.created_at DESC LIMIT $4`,
        [q.kind ?? null, q.identity ?? null, q.q ?? null, EXPORT_LIMIT],
      );
      return {
        name: "العملاء",
        columns: [
          { header: "الاسم", width: 28 },
          { header: "النوع", width: 10 },
          { header: "المدينة" },
          ...(showPhone ? [{ header: "جوال المدير", width: 14 }] : []),
          { header: "الطلبات", width: 10 },
          { header: "تأكيد الهوية (للأفراد)" },
          { header: "تاريخ التسجيل" },
        ],
        rows: rows.map((f) => [
          f.name,
          label(CUSTOMER_KIND_AR, f.kind),
          f.city_id,
          ...(showPhone ? [localPhone(f.phone)] : []),
          f.request_count,
          f.kind === "individual" ? (f.identity_verified_at ? "مؤكّدة" : "ما تأكّدت") : "",
          riyadhStamp(f.created_at),
        ]),
      };
    },
  },
  providers: {
    permission: "providers.view",
    title: "المزوّدين",
    async build({ db, query, showPhone }) {
      const { status } = providersQuery.parse(query);
      const rows = await db.query<{
        trade_name: string;
        categories: string[];
        status: string;
        submitted_at: Date | null;
        verified_at: Date | null;
        created_at: Date;
        phone: string | null;
      }>(
        `SELECT p.trade_name, p.categories, p.status, p.submitted_at, p.verified_at, p.created_at, u.phone
           FROM providers p LEFT JOIN users u ON u.id = p.user_id
          WHERE ($1::text IS NULL OR p.status = $1) ORDER BY p.created_at DESC LIMIT $2`,
        [status ?? null, EXPORT_LIMIT],
      );
      return {
        name: "المزوّدين",
        columns: [
          { header: "الاسم التجاري", width: 28 },
          { header: "الأقسام", width: 30 },
          { header: "الحالة" },
          ...(showPhone ? [{ header: "الجوال", width: 14 }] : []),
          { header: "تاريخ التقديم" },
          { header: "تاريخ التوثيق" },
          { header: "تاريخ التسجيل" },
        ],
        rows: rows.map((p) => [
          p.trade_name,
          cats(p.categories),
          label(PROVIDER_STATUS_AR, p.status),
          ...(showPhone ? [localPhone(p.phone)] : []),
          riyadhStamp(p.submitted_at),
          riyadhStamp(p.verified_at),
          riyadhStamp(p.created_at),
        ]),
      };
    },
  },
  stats: {
    permission: "reports.view",
    title: "الأرقام شهر بشهر",
    async build({ db, now, query }) {
      noQuery.parse(query);
      const { months } = await serviceStats(db, now);
      return {
        name: "الأرقام شهر بشهر",
        columns: [
          { header: "الشهر", width: 10 },
          { header: "الطلبات", width: 10 },
          { header: "عملاء نشطين", width: 12 },
          { header: "مزوّدين نشطين", width: 12 },
          { header: "مزوّدين موثّقين جدد", width: 16 },
          { header: "متوسط العروض للطلب", width: 16 },
          { header: "دقائق لأول عرض (متوسط)", width: 18 },
          { header: "مكتمل", width: 10 },
          { header: "قيمة المكتمل (ريال)", width: 16 },
          { header: "نسبة الإكمال %", width: 14 },
          { header: "نسبة الإلغاء %", width: 14 },
          { header: "نسبة البلاغات %", width: 14 },
        ],
        rows: months.map((m) => [
          m.month,
          m.requests,
          m.activeCustomers,
          m.activeProviders,
          m.newVerifiedProviders,
          m.avgOffersPerRequest,
          m.avgMinutesToFirstOffer,
          m.completed,
          riyals(m.completedValueHalalas),
          m.completionRatePct,
          m.cancelRatePct,
          m.disputeRatePct,
        ]),
      };
    },
  },
  audit: {
    permission: "audit.view",
    title: "سجل الإجراءات",
    async build({ db, query }) {
      noQuery.parse(query);
      // بدون التفاصيل: ممكن فيها بيانات شخصية (رقم موظف أُضيف مثلًا). التفاصيل تنقرأ من اللوحة نفسها.
      const rows = await db.query<{
        at: Date;
        actor_role: string | null;
        actor_name: string | null;
        action: string;
        entity: string | null;
        entity_id: string | null;
      }>(
        `SELECT a.at, a.actor_role, u.display_name AS actor_name, a.action, a.entity, a.entity_id
           FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT $1`,
        [EXPORT_LIMIT],
      );
      return {
        name: "سجل الإجراءات",
        columns: [
          { header: "الوقت" },
          { header: "الدور" },
          { header: "الاسم", width: 22 },
          { header: "الإجراء", width: 28 },
          { header: "النوع" },
          { header: "المعرّف", width: 38 },
        ],
        rows: rows.map((a): Cell[] => [riyadhStamp(a.at), a.actor_role, a.actor_name, a.action, a.entity, a.entity_id]),
      };
    },
  },
} satisfies Record<string, ExportDef>;

export type ExportTable = keyof typeof EXPORTS;
export const EXPORT_TABLES = Object.keys(EXPORTS) as ExportTable[];

export async function buildExport(
  db: Db,
  table: string,
  staff: { staffRole: StaffRole; perms: PermissionMap },
  query: unknown,
  now: Date,
): Promise<{ table: ExportTable; sheet: Sheet }> {
  if (!(EXPORT_TABLES as string[]).includes(table)) throw new ApiError(404, "not_found");
  const def: ExportDef = EXPORTS[table as ExportTable];
  if (!can(staff.staffRole, def.permission, staff.perms)) throw new ApiError(403, "forbidden");
  const sheet = await def.build({ db, now, query, showPhone: can(staff.staffRole, "customers.view", staff.perms) });
  return { table: table as ExportTable, sheet };
}
