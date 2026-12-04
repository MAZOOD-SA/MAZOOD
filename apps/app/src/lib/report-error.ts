// بلاغ الأخطاء من الشاشات للخادم (القرار ٧٣). الخادم ينظّفها من البيانات الشخصية ويحفظها، وتطلع
// للمدير العام والمالك في صفحة «الأخطاء».
//
// قواعد البلاغ:
//  - الوضع التجريبي ما يبلّغ (ما فيه خادم حقيقي).
//  - أخطاء الخادم المعروفة (ApiClientError) ما نبلّغ عنها: الخادم سجّلها بنفسه، أو هي رفض متوقع.
//  - نفس الخطأ مرة وحدة بس في الجلسة، وبحد أقصى ٢٠ بلاغ، عشان شاشة عالقة ما ترسل آلاف البلاغات.
//  - فشل البلاغ نفسه ما يطلع للمستخدم أبدًا.
import { CLIENT_ERROR_LIMITS, type ClientErrorReport } from "@mazood/shared";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { api, IS_WEB, LIVE } from "@/api/client";
import { ApiClientError } from "@/api/errors";
import { loadToken } from "@/api/session";

const MAX_REPORTS_PER_SESSION = 20;
const reported = new Set<string>();
let reportCount = 0;

const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);

function describe(err: unknown): { name: string; message: string; stack?: string } {
  if (err instanceof Error) return { name: err.name || "Error", message: err.message, stack: err.stack };
  if (typeof err === "string") return { name: "Error", message: err };
  try {
    return { name: "NonError", message: JSON.stringify(err) ?? String(err) };
  } catch {
    return { name: "NonError", message: String(err) };
  }
}

function currentWebRoute(): string | undefined {
  return IS_WEB ? window.location.pathname : undefined;
}

/** يرسل الخطأ للخادم بالخلفية. ما ينتظر، وما يرمي. */
export function reportError(err: unknown, route?: string): void {
  if (!LIVE || err instanceof ApiClientError) return;
  const d = describe(err);
  const key = `${d.name}|${d.message}`;
  if (reported.has(key) || reportCount >= MAX_REPORTS_PER_SESSION) return;
  reported.add(key);
  reportCount += 1;
  const body: ClientErrorReport = {
    name: clip(d.name || "Error", CLIENT_ERROR_LIMITS.name),
    message: clip(d.message, CLIENT_ERROR_LIMITS.message),
    stack: d.stack ? clip(d.stack, CLIENT_ERROR_LIMITS.stack) : undefined,
    route: (() => {
      const r = route ?? currentWebRoute();
      return r ? clip(r, CLIENT_ERROR_LIMITS.route) : undefined;
    })(),
    platform: Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web",
    appVersion: Constants.expoConfig?.version ? clip(Constants.expoConfig.version, CLIENT_ERROR_LIMITS.appVersion) : undefined,
  };
  void (async () => {
    try {
      await api("/v1/client-errors", { method: "POST", body, token: await loadToken() });
    } catch {
      // البلاغ مو أهم من الشاشة: لو فشل (ما فيه إنترنت مثلًا) نتركه.
    }
  })();
}

type ErrorUtilsShape = {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
};

let installed = false;

/**
 * يلتقط الأخطاء اللي ما مرّت على حدود الشاشات: أخطاء الأحداث (ضغط زر)، والوعود اللي ما أحد التقط رفضها.
 * الموقع: أحداث المتصفح. التطبيق: معالج React Native العام (ونخلي المعالج الأصلي يكمل شغله).
 */
export function installGlobalErrorReporting(): void {
  if (installed || !LIVE) return;
  installed = true;
  if (IS_WEB) {
    window.addEventListener("error", (e) => reportError(e.error ?? e.message));
    window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
    return;
  }
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (!errorUtils) return;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error);
    previous(error, isFatal);
  });
}
