// بلاغ خطأ من الشاشة (الموقع أو التطبيق) للخادم (القرار ٧٣). نفس الحدود في الطرفين: الواجهة تقص
// النص قبل الإرسال، والخادم يرفض الأطول. والخادم ينظّف النص من البيانات الشخصية قبل ما يحفظه.
import { z } from "zod";

export const CLIENT_ERROR_LIMITS = { name: 100, message: 1000, stack: 8000, route: 200, appVersion: 40 } as const;

export const clientErrorBody = z.object({
  name: z.string().min(1).max(CLIENT_ERROR_LIMITS.name),
  message: z.string().max(CLIENT_ERROR_LIMITS.message),
  stack: z.string().max(CLIENT_ERROR_LIMITS.stack).optional(),
  /** مسار الشاشة (مثل /request/abc). الخادم يشيل منه أي استعلام بعد «?». */
  route: z.string().max(CLIENT_ERROR_LIMITS.route).optional(),
  platform: z.enum(["web", "ios", "android"]),
  appVersion: z.string().max(CLIENT_ERROR_LIMITS.appVersion).optional(),
});
export type ClientErrorReport = z.infer<typeof clientErrorBody>;
