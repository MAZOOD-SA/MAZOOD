// إرسال الإيميل (المرحلة ٧: التقرير الأسبوعي وتأكيد إيميل المالك). نفس فكرة sms.ts: واجهة وحدة،
// وكل مزوّد دالة هنا تُختار بـ EMAIL_PROVIDER (server.ts).
//
// الحين: console (التطوير: يطبع الإيميل في الطرفية) وnone (بدون إيميل). ما عندنا حساب إرسال باسم الشركة للحين
// (docs/services.md)، فالتقرير يوصل للمالك تنبيه داخل التطبيق. لما ينفتح الحساب (المقترح Amazon SES أو Postmark)
// ننضيف دالة بنفس الواجهة من وثائق المزوّد الرسمية، ونحط المفتاح في متغير بيئة.
export interface EmailSender {
  /** false = ما فيه مزوّد مضبوط، والمتصل يكمل بدون إيميل (التنبيه داخل التطبيق يكفي). */
  readonly enabled: boolean;
  send(to: string, subject: string, text: string): Promise<void>;
}

/** للتطوير فقط: يطبع الإيميل في الطرفية. الإعدادات ترفضه في الإنتاج. */
export function consoleEmail(log: (m: string) => void = console.log): EmailSender {
  return {
    enabled: true,
    async send(to, subject, text) {
      log(`[إيميل تطوير] إلى ${to}\nالموضوع: ${subject}\n${text}`);
    },
  };
}

export const noEmail: EmailSender = {
  enabled: false,
  async send() {
    throw new Error("ما فيه مزوّد إيميل مضبوط");
  },
};

/** فحص بسيط لشكل الإيميل. التأكيد الحقيقي إنه يخص المالك: الرابط اللي يوصله. */
export const EMAIL_RE = /^[^\s@<>"']{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
