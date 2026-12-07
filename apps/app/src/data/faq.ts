// أسئلة صفحة «مساعدة»: الافتراضية في @mazood/shared (faq.ts)، والخادم يرجّع النسخة المعدّلة من اللوحة (القرار ٧٧).
// الشاشة تعرض الافتراضية لين يوصل رد الخادم، أو لو ما وصل.
import { DEFAULT_FAQ, type FaqAudience } from "@mazood/shared";
import type { Localized } from "@/i18n/I18nProvider";

export type FaqItem = { q: Localized; a: Localized };
export type FaqRole = FaqAudience;

export const FAQ: Record<FaqRole, readonly FaqItem[]> = DEFAULT_FAQ;

/** أسئلة المساعدة حسب نوع الحساب. الموظف يشوف القائمتين عشان يرد على الكل. */
export function faqFor(role: FaqRole | "staff"): readonly FaqItem[] {
  return role === "staff" ? [...FAQ.factory, ...FAQ.provider] : FAQ[role];
}
