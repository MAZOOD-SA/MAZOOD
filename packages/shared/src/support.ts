// تذاكر الدعم وشاشة «الطلبات» في اللوحة (المرحلة ٦، القرار ٧٧، docs/plans/phase-6.md).
// العميل والمزوّد يكتبون لنا من «مساعدة»، وخدمة العملاء ترد من اللوحة. الحدود والصيغ هنا، والخادم يطبّقها.
import { z } from "zod";
import { CATEGORY_IDS } from "./categories.ts";
import { REQUEST_STATUSES } from "./order-flow.ts";

export const TICKET_TOPICS = ["account", "verification", "request", "suggestion", "other"] as const;
export type TicketTopic = (typeof TICKET_TOPICS)[number];

/**
 * new: ما رد عليها أحد من الفريق. in_progress: رد الفريق مرة بالأقل. closed: انقفلت.
 * لو العميل كتب في تذكرة مقفولة ترجع «قيد المعالجة».
 */
export const TICKET_STATUSES = ["new", "in_progress", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** حماية من الإزعاج: كم تذكرة جديدة يفتح الحساب في ٢٤ ساعة، وطول الرسالة. */
export const TICKETS_PER_DAY = 5;
export const TICKET_BODY_MAX = 2000;

const ticketText = z.string().trim().min(3).max(TICKET_BODY_MAX);

export const createTicketBody = z
  .object({
    topic: z.enum(TICKET_TOPICS),
    body: ticketText,
    /** اختياري: طلب من طلبات العميل (أو طلب أرسل عليه المزوّد عرض). */
    requestId: z.string().uuid().optional(),
  })
  .strict();
export type CreateTicketBody = z.infer<typeof createTicketBody>;

export const ticketMessageBody = z.object({ body: ticketText }).strict();
export const staffTicketMessageBody = z.object({ body: ticketText, internal: z.boolean() }).strict();

/** «open» = الجديدة وقيد المعالجة مع بعض (الافتراضي في اللوحة). */
export const adminTicketListQuery = z.object({ status: z.enum(["open", "all", ...TICKET_STATUSES]).optional() }).strict();

// ── شاشة «الطلبات» في اللوحة ──

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date_invalid");
export const adminRequestListQuery = z
  .object({
    /** رقم الطلب (أول ٨ حروف أو كامل) أو اسم العميل. */
    q: z.string().trim().max(100).optional(),
    status: z.enum(REQUEST_STATUSES).optional(),
    category: z.enum(CATEGORY_IDS as [string, ...string[]]).optional(),
    /** من وإلى (تاريخ الإنشاء بتوقيت الرياض، شامل). */
    from: isoDay.optional(),
    to: isoDay.optional(),
  })
  .strict();
export type AdminRequestListQuery = z.infer<typeof adminRequestListQuery>;

export const adminRequestNoteBody = z.object({ body: z.string().trim().min(3).max(1000) }).strict();
/** إلغاء طلب من اللوحة (المدير العام والمالك): السبب إلزامي ويوصل للطرفين. */
export const staffCancelBody = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
