// تعديل نصوص التنبيهات والرسائل من اللوحة (المرحلة ٦، القرار ٧٧). النص الافتراضي في notifications.ts،
// والبديل ينحفظ في جدول message_templates. القاعدة: البديل يستخدم نفس المتغيرات ({title} و{n}) اللي
// في الافتراضي، لا أقل ولا أكثر، عشان ما يطلع تنبيه ناقص («طلب  وصل») أو فيه قوس ما انعبى.
import { z } from "zod";
import { NOTIFICATION_TEXT, type NotificationEvent } from "./notifications.ts";

export const TEMPLATE_MAX = 300;
const PLACEHOLDER = /\{(\w+)\}/g;

const placeholdersOf = (text: string) => new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]));

/** المشاكل في نص بديل (فاضي = سليم). missing:title، أو unknown:x. */
export function templateProblems(event: NotificationEvent, locale: "ar" | "en", text: string): string[] {
  const want = placeholdersOf(NOTIFICATION_TEXT[event][locale]);
  const got = placeholdersOf(text);
  return [...[...want].filter((p) => !got.has(p)).map((p) => `missing:${p}`), ...[...got].filter((p) => !want.has(p)).map((p) => `unknown:${p}`)];
}

export const messageTemplateBody = z
  .object({
    ar: z.string().trim().min(5).max(TEMPLATE_MAX),
    en: z.string().trim().min(5).max(TEMPLATE_MAX),
  })
  .strict();
export type MessageTemplateBody = z.infer<typeof messageTemplateBody>;

/** النص الفعلي: البديل لو موجود، وإلا الافتراضي. */
export type TemplateOverrides = Partial<Record<NotificationEvent, { ar: string; en: string }>>;
