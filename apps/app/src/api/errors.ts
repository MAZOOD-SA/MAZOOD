// خطأ من الخادم (الحقيقي أو التجريبي): رمز الخطأ والحالة، والواجهة تحوّله لرسالة (mapping.ts).
export class ApiClientError extends Error {
  code: string;
  status: number;
  retryAfterSeconds?: number;
  /** الرقم المرجعي من الخادم لما يصير خلل عنده (٥٠٠). يطلع للمستخدم عشان يعطيه لخدمة العملاء. */
  ref?: string;
  constructor(status: number, code: string, retryAfterSeconds?: number, ref?: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.ref = ref;
  }
}
