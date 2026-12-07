// الاتصال بالخادم. إذا ما فيه EXPO_PUBLIC_API_URL يشتغل التطبيق بالوضع التجريبي: نفس الطلبات
// تروح لخادم تجريبي داخل المتصفح (src/demo/server.ts) ببيانات وهمية، فكل الشاشات تشتغل بدون خادم.
// ممنوع نحط هنا أي مفتاح سري: كل متغير يبدأ بـ EXPO_PUBLIC_ يوصل لكل من يفتح التطبيق.
//
// الجلسة:
//  - الجوال: رمز الجلسة في رأس Authorization (محفوظ في خزنة الجوال المشفّرة، session.ts).
//  - الموقع: الخادم يحط الجلسة في كوكي محمي (HttpOnly) ما يقدر كود الصفحة يقراه. نرسله بـ
//    credentials: "include"، ومعه الرأس X-Requested-With اللي يحمي من الطلبات المزوّرة (CSRF).
import { setServerReachable } from "./connection";
import { demoApi, demoUpload } from "@/demo/server";
import { ApiClientError } from "./errors";

export { ApiClientError };

export const API_URL: string | null = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || null;
/** true: نتكلم مع الخادم الحقيقي. false: النموذج التجريبي. */
export const LIVE = API_URL !== null;
/** نشتغل داخل متصفح (الموقع)، مو تطبيق الجوال. */
export const IS_WEB = typeof window !== "undefined" && typeof window.document !== "undefined";

const BASE_HEADERS = { "x-requested-with": "mazood" };
const CREDENTIALS: RequestCredentials = IS_WEB ? "include" : "omit";

/** رفع ملف (multipart). ما نحدد content-type: المتصفح أو الجوال يحطه مع الحدود (boundary). */
export async function apiUpload<T = unknown>(path: string, form: FormData, token: string | null): Promise<T> {
  // الوضع التجريبي: الخادم التجريبي داخل المتصفح (src/demo/server.ts) بنفس شكل الردود.
  if (!API_URL) return demoUpload<T>(path, form, token);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      body: form,
      credentials: CREDENTIALS,
      headers: { ...BASE_HEADERS, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    setServerReachable(false);
    throw new ApiClientError(0, "network");
  }
  setServerReachable(true);
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; ref?: string } } | null;
  if (!res.ok) throw new ApiClientError(res.status, json?.error?.code ?? "server", undefined, json?.error?.ref);
  return json as T;
}

/** رابط ملف من الخادم (صور التنفيذ): مسار نسبي على الخادم، أو رابط كامل في الوضع التجريبي. */
export function fileUrl(path: string): string {
  return /^(https?:|blob:|data:)/.test(path) ? path : `${API_URL ?? ""}${path}`;
}

export type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";

export async function api<T = unknown>(path: string, opts: { method?: ApiMethod; body?: unknown; token?: string | null } = {}): Promise<T> {
  if (!API_URL) return demoApi<T>(opts.method ?? "GET", path, opts.body, opts.token ?? null);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      credentials: CREDENTIALS,
      headers: {
        ...BASE_HEADERS,
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    setServerReachable(false);
    throw new ApiClientError(0, "network");
  }
  setServerReachable(true);
  if (res.status === 204) return undefined as T;
  const json = (await res.json().catch(() => null)) as { error?: { code?: string; retryAfterSeconds?: number; ref?: string } } | null;
  if (!res.ok) throw new ApiClientError(res.status, json?.error?.code ?? "server", json?.error?.retryAfterSeconds, json?.error?.ref);
  return json as T;
}

/**
 * تحميل ملف من الخادم (التصدير لـ Excel، القرار ٧٧). في الموقع: المتصفح يحفظه باسمه من الخادم.
 * في تطبيق الجوال ما فيه مكان نحفظ فيه الملف، فالشاشة تقول افتح اللوحة من الكمبيوتر.
 * يرجّع false لو ما ينفع هنا (الجوال أو النسخة التجريبية).
 */
export async function apiDownload(path: string, token: string | null): Promise<boolean> {
  if (!API_URL || !IS_WEB) return false;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      credentials: CREDENTIALS,
      headers: { ...BASE_HEADERS, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    setServerReachable(false);
    throw new ApiClientError(0, "network");
  }
  setServerReachable(true);
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { error?: { code?: string; ref?: string } } | null;
    throw new ApiClientError(res.status, json?.error?.code ?? "server", undefined, json?.error?.ref);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "mazood-export.xlsx";
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
