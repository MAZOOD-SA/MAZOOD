// مشاركة رابط الدعوة (القرار ٦٦) بدون مكتبة جديدة:
//  - الجوال (التطبيق): نافذة المشاركة في النظام (واتساب، رسائل...).
//  - الموقع في الجوال: نافذة المشاركة في المتصفح لو موجودة.
//  - الموقع في الكمبيوتر: ينسخ الرابط.
import { invitePath } from "@mazood/shared";
import { Platform, Share } from "react-native";

/** رابط الموقع العام لرابط الدعوة. في الموقع: نفس العنوان المفتوح. في التطبيق: EXPO_PUBLIC_WEB_URL. */
export function inviteUrl(code: string): string {
  const base = Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : (process.env.EXPO_PUBLIC_WEB_URL ?? "").replace(/\/$/, "");
  return `${base}${invitePath(code)}`;
}

/** يشارك الرابط أو ينسخه. يرجّع وش صار، عشان الشاشة تقول للمستخدم. */
export async function shareOrCopy(url: string, message: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (Platform.OS !== "web") {
      await Share.share({ message: `${message}\n${url}` });
      return "shared";
    }
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    if (nav?.share && /Mobi|Android|iPhone/i.test(nav.userAgent)) {
      await nav.share({ text: message, url });
      return "shared";
    }
    if (nav?.clipboard) {
      await nav.clipboard.writeText(url);
      return "copied";
    }
  } catch {
    // المستخدم قفل نافذة المشاركة، أو المتصفح منع النسخ.
  }
  return "failed";
}

/** ينسخ الرابط بس (الموقع). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // ممنوع من المتصفح.
  }
  return false;
}
