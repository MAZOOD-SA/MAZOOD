// إعدادات الوكلاء (القرار ٦٤): تشغيل وإيقاف، والحد الشهري للتكلفة.
// الحد قرار فلوس، فالمالك بس يغيّره (نفس قاعدة العمولة ورسوم الإلغاء).
import { z } from "zod";

export const aiSettingsSchema = z
  .object({
    /** الوكلاء شغالين. لو مقفول، كل شي يكمّل يدوي (البطاقة تفتح فاضية للتعديل). */
    enabled: z.boolean(),
    /** أقصى تكلفة في الشهر بالهللة. لو وصلها، الوكلاء توقف لين يبدأ الشهر الجاي أو يرفعه المالك. */
    monthlyCapHalalas: z.number().int().min(0).max(10_000_000_00),
  })
  .strict();

export type AiSettings = z.infer<typeof aiSettingsSchema>;

/** ٣٠٠ ريال في فترة التجربة (قرار المالك، 30 نوفمبر 2026، docs/plans/ai-native.md القسم ٩). */
export const DEFAULT_AI_SETTINGS: AiSettings = { enabled: true, monthlyCapHalalas: 300_00 };
