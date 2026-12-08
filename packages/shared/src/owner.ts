// لوحة المالك و«بانتظار قرارك» (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md).
// القواعد المشتركة بين الخادم والواجهة: حدود «صحة المنصة»، وأنواع القرارات اللي تنتظر المالك، وقاعدة «فرصة توسّع».
import { z } from "zod";

/**
 * متى رقم «صحة المنصة» يطلع بلون تنبيه (المقترح في الخطة، ويتغيّر من الإعدادات):
 * - متوسط العروض على الطلب أقل من minOffersPerRequest.
 * - متوسط الوقت لأول عرض أكثر من maxMinutesToFirstOffer دقيقة.
 * - نسبة الإلغاء أكثر من maxCancelRatePct٪.
 */
export const healthAlertsSchema = z
  .object({
    minOffersPerRequest: z.number().min(0).max(50),
    maxMinutesToFirstOffer: z
      .number()
      .int()
      .min(1)
      .max(7 * 24 * 60),
    maxCancelRatePct: z.number().min(0).max(100),
  })
  .strict();
export type HealthAlerts = z.infer<typeof healthAlertsSchema>;
export const DEFAULT_HEALTH_ALERTS: HealthAlerts = { minOffersPerRequest: 2, maxMinutesToFirstOffer: 120, maxCancelRatePct: 15 };

/** أرقام «صحة المنصة» لشهر واحد (من serviceStats). null = ما فيه بيانات كفاية. */
export type HealthNumbers = {
  avgOffersPerRequest: number | null;
  avgMinutesToFirstOffer: number | null;
  cancelRatePct: number | null;
};

/** أي رقم برا الحد الطبيعي؟ الرقم الفاضي (null) ما يطلع تنبيه: ما نقلق المالك من شهر بدون طلبات. */
export function healthFlags(h: HealthNumbers, limits: HealthAlerts) {
  return {
    avgOffersPerRequest: h.avgOffersPerRequest != null && h.avgOffersPerRequest < limits.minOffersPerRequest,
    avgMinutesToFirstOffer: h.avgMinutesToFirstOffer != null && h.avgMinutesToFirstOffer > limits.maxMinutesToFirstOffer,
    cancelRatePct: h.cancelRatePct != null && h.cancelRatePct > limits.maxCancelRatePct,
  };
}

/**
 * «فرصة توسّع» في قسم: فيه طلبات أكثر من ٣ لكل مزوّد موثّق، أو فيه طلبات وما فيه مزوّد.
 * نفس القاعدة في شاشة «الأرقام» ولوحة المالك.
 */
export function isOpportunity(c: { requests: number; providers: number; requestsPerProvider: number | null }): boolean {
  return c.requests > 0 && (c.providers === 0 || (c.requestsPerProvider ?? 0) >= 3);
}

/** الفرق بالنسبة بين رقمين (للسهم «▲ ١٢٪»). null لما ما نقدر نقارن (اللي قبل صفر أو فاضي). مقرّب لأقرب رقم صحيح. */
export function changePct(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

// ───────── «بانتظار قرارك» ─────────

/**
 * أنواع اللي ينتظر قرار المالك (جدول owner_approvals):
 * - commission_change: المدير العام يقترح نسبة عمولة جديدة. الموافقة تغيّرها مباشرة.
 * - refund: استرجاع فوق الحد (refundApprovalHalalas). القائمة جاهزة تستقبله، والتنفيذ مع الفوترة (المرحلة ٥).
 */
export const OWNER_APPROVAL_KINDS = ["commission_change", "refund"] as const;
export type OwnerApprovalKind = (typeof OWNER_APPROVAL_KINDS)[number];
export const OWNER_APPROVAL_STATUSES = ["pending", "approved", "rejected", "withdrawn"] as const;
export type OwnerApprovalStatus = (typeof OWNER_APPROVAL_STATUSES)[number];

/** اقتراح عمولة جديدة: النسبة بنقاط الأساس (٢٥٠ = ٢٫٥٪) بنفس حدود الإعداد، مع السبب. */
export const commissionProposalBody = z
  .object({
    commissionBps: z.number().int().min(0).max(3000),
    reason: z.string().trim().min(5, "reason_required").max(500),
  })
  .strict();
export type CommissionProposalBody = z.infer<typeof commissionProposalBody>;

/** قرار المالك. الرفض لازم معه سبب (يوصل للي طلب). */
export const ownerDecisionBody = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((b) => b.decision === "approve" || (b.reason?.length ?? 0) >= 5, { message: "reason_required", path: ["reason"] });
export type OwnerDecisionBody = z.infer<typeof ownerDecisionBody>;

// ───────── التقرير الأسبوعي (المرحلة ٧، القسم ج) ─────────

/** متى يوصل التقرير الأسبوعي بتوقيت الرياض. weekday: ٠ = الأحد ... ٦ = السبت. المقترح: الأحد ٨ الصبح. */
export const weeklyReportSettingsSchema = z
  .object({
    enabled: z.boolean(),
    weekday: z.number().int().min(0).max(6),
    hour: z.number().int().min(0).max(23),
  })
  .strict();
export type WeeklyReportSettings = z.infer<typeof weeklyReportSettingsSchema>;
export const DEFAULT_WEEKLY_REPORT: WeeklyReportSettings = { enabled: true, weekday: 0, hour: 8 };

/** إيميل المالك للتقرير. ما يُستخدم إلا بعد التأكيد برابط. */
export const ownerEmailBody = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(200)
      .regex(/^[^\s@<>"']{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i, "email_invalid"),
  })
  .strict();

// ───────── تأكيد إضافي، والتصدير، ونقل الملكية (المرحلة ٧، القسم ب) ─────────

/** رمز التحقق الجديد للعمليات الحساسة (التصدير ونقل الملكية). */
export const stepUpCode = z.string().regex(/^\d{6}$/, "otp_invalid");
export const dataExportBody = z.object({ code: stepUpCode }).strict();

/** مهلة نقل الملكية قبل ما يقدر المالك الجديد يأكّد (القرار ٧٨): ٧٢ ساعة. */
export const OWNER_TRANSFER_DELAY_HOURS = 72;
/** بعد المهلة، كم يوم يقدر المالك الجديد يأكّد فيها قبل ما ينتهي الطلب. */
export const OWNER_TRANSFER_CONFIRM_DAYS = 7;

export const ownerTransferBody = z
  .object({
    newOwnerPhone: z.string().trim().min(9).max(20),
    oldOwnerAfter: z.enum(["general_manager", "inactive"]),
    code: stepUpCode,
  })
  .strict();
export type OwnerTransferBody = z.infer<typeof ownerTransferBody>;
export const ownerTransferAcceptBody = z.object({ code: stepUpCode }).strict();
