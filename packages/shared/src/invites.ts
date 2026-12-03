// روابط الدعوة (القرار ٦٦، docs/plans/launch-readiness.md البند ج١).
// الرابط فيه رمز عشوائي بس: ما فيه اسم ولا رقم ولا أي بيانات شخصية.
import { z } from "zod";
import { containsContactInfo } from "./contact.ts";

export const INVITE_KINDS = ["customer", "provider"] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

export const INVITE_CODE_RE = /^[A-Za-z0-9]{8,32}$/;
export const inviteCodeSchema = z.string().regex(INVITE_CODE_RE);

/** مسار الرابط في الموقع والتطبيق: /i/<الرمز> */
export const invitePath = (code: string) => `/i/${code}`;

/**
 * المصدر: وصف عام للقياس، مثل «الشريك، الموجة ١». ممنوع فيه رقم جوال أو إيميل:
 * الأرقام والأسماء تبقى عند الشريك (docs/ideas/partner-100-owners.md).
 */
export const inviteSourceSchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .refine((s) => !containsContactInfo(s), { message: "contact_info" });

export const createInviteBody = z.object({ kind: z.enum(INVITE_KINDS), source: inviteSourceSchema }).strict();

/** أرقام الرابط: انفتح، وسجّل، و«بدأ» (العميل رفع أول طلب، والمزوّد توثّق). */
export type InviteCounts = { opens: number; signups: number; activated: number };
