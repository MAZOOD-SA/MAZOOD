// إرسال الرسائل النصية. واجهة وحدة، وكل مزوّد دالة هنا تُختار بـ SMS_PROVIDER (server.ts).
// جاهز: تقنيات (taqnyat). مزوّد ثاني (يونيفونك أو مسجات...) = دالة جديدة بنفس الواجهة، من وثائقه الرسمية.
// الإعداد خطوة بخطوة في docs/deploy.md (قسم «الرسائل النصية»).
import { maskPhone } from "./security.ts";

export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}

/** للتطوير فقط: يطبع الرسالة في الطرفية. الإعدادات ترفض هذا الخيار في الإنتاج. */
export function consoleSms(log: (m: string) => void = console.log): SmsSender {
  return {
    async send(phone, text) {
      log(`[SMS تطوير] إلى ${phone}: ${text}`);
    },
  };
}

/** لما ما فيه مزوّد مضبوط: نفشل بوضوح بدل ما نتظاهر بإننا أرسلنا. */
export function noSms(): SmsSender {
  return {
    async send(phone) {
      throw new Error(`ما فيه مزوّد رسائل مضبوط. ما أُرسل شي إلى ${maskPhone(phone)}`);
    },
  };
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

/**
 * تقنيات (Taqnyat). الوثائق الرسمية: https://dev.taqnyat.sa/en/doc/sms/ (راجعناها ٧ ديسمبر ٢٠٢٦).
 * POST https://api.taqnyat.sa/v1/messages، والمصادقة Authorization: Bearer، والجسم JSON:
 * recipients (أرقام دولية بدون + ولا 00)، وbody، وsender (اسم مرسل معتمد). النجاح 201.
 * الخطأ يرمي بدون نص الرسالة ولا الرقم كامل (الرمز ما يطلع في السجلات)، والمتصل يتعامل معه (auth.ts يبطل الرمز).
 */
export function taqnyatSms(opts: { token: string; sender: string; fetch?: FetchLike; timeoutMs?: number }): SmsSender {
  const doFetch: FetchLike = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  return {
    async send(phone, text) {
      const res = await doFetch("https://api.taqnyat.sa/v1/messages", {
        method: "POST",
        headers: { authorization: `Bearer ${opts.token}`, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ recipients: [phone.replace(/^\+/, "")], body: text, sender: opts.sender }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
      });
      if (res.status < 200 || res.status >= 300) {
        let reason = "";
        try {
          reason = String((JSON.parse(await res.text()) as { message?: unknown }).message ?? "").slice(0, 200);
        } catch {
          // الرد مو JSON: يكفينا رقم الحالة.
        }
        throw new Error(`تقنيات رفضت الرسالة إلى ${maskPhone(phone)}: ${res.status}${reason ? ` ${reason}` : ""}`);
      }
    },
  };
}
