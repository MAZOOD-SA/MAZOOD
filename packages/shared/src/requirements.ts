// اشتراطات الطلب (القرار ٧٤، docs/plans/launch-readiness.md البند ٧): قائمة ثابتة لكل قسم،
// وكل اشتراط مربوط بنوع مستند موثّق عند المزوّد. الطلب يوصل بس للمزوّد اللي مستنده مقبول وساري.
// الحين قسم النقل بس. إضافة قسم = سطر هنا + نوع مستند في providers.ts.
import type { DocType } from "./providers.ts";

export const REQUIREMENTS = {
  transport: {
    flatbed_truck: "flatbed_registration", // سطحة لوري
    cargo_insurance: "cargo_insurance", // تأمين على الحمولة
    heavy_driver: "heavy_driver_license", // سائق برخصة نقل ثقيل
  },
} as const satisfies Record<string, Record<string, DocType>>;

/** أقصى عدد اشتراطات في الطلب. */
export const MAX_REQUIREMENTS = 5;

/** اشتراطات القسم (فاضي لو القسم ما فيه). */
export function requirementsOf(category: string): string[] {
  return Object.keys((REQUIREMENTS as Record<string, Record<string, DocType>>)[category] ?? {});
}

/** المستند اللي يغطي الاشتراط في هذا القسم. */
export function docForRequirement(category: string, requirement: string): DocType | null {
  return (REQUIREMENTS as Record<string, Record<string, DocType>>)[category]?.[requirement] ?? null;
}

/** صحيحة: كلها من قسم الطلب، بدون تكرار، وما تتعدى الحد. الفاضي صحيح. */
export function validRequirements(category: string, ids: readonly string[]): boolean {
  return ids.length <= MAX_REQUIREMENTS && new Set(ids).size === ids.length && ids.every((id) => docForRequirement(category, id) !== null);
}

/**
 * الاشتراطات اللي تغطيها مستندات المزوّد (مقبولة وسارية): نفس القاعدة في الخادم والخادم التجريبي.
 * approvedDocs: أنواع المستندات المقبولة غير المنتهية.
 */
export function coveredRequirements(category: string, approvedDocs: readonly string[]): string[] {
  return requirementsOf(category).filter((r) => approvedDocs.includes(docForRequirement(category, r) as string));
}

/** هل مستندات المزوّد تغطي كل اشتراطات الطلب؟ طلب بدون اشتراطات يغطيه الكل. */
export function coversAll(category: string, required: readonly string[], approvedDocs: readonly string[]): boolean {
  const covered = coveredRequirements(category, approvedDocs);
  return required.every((r) => covered.includes(r));
}

/** كل الاشتراطات (من كل الأقسام) اللي تغطيها هذي المستندات. يستخدمها الخادم لفلترة الطلبات في استعلام واحد. */
export function allCoveredRequirements(approvedDocs: readonly string[]): string[] {
  return Object.keys(REQUIREMENTS).flatMap((c) => coveredRequirements(c, approvedDocs));
}
