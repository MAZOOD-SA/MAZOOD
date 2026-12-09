// التنبيهات (الخطوة ١٠ في docs/plans/phase-4.md، القسم ٧، ومعها أحداث السوق).
// مكان واحد: كل حدث، ولمين، وأي قناة، ونصّه بالعربي والإنجليزي. الخادم يكتب التنبيه ويرسله،
// والواجهة تعرضه من نفس النصوص. والفريق يقدر يكتب نص بديل لأي حدث من اللوحة (جدول message_templates، content.ts).
import { z } from "zod";

/**
 * push: إشعار جوال (مجاني). smsCandidate: يقدر يروح رسالة نصية لو الحدث في الإعداد smsEvents
 * (لها تكلفة، فالمقترح ثلاث أحداث بس). كل الأحداث تظهر داخل التطبيق.
 */
export const NOTIFICATION_EVENTS = {
  new_request: { push: true, sms: null },
  direct_request: { push: true, sms: null },
  first_offer: { push: true, sms: "first_offer" },
  more_offers: { push: true, sms: null },
  approval_needed: { push: true, sms: null },
  offer_accepted: { push: true, sms: "offer_accepted" },
  offer_not_selected: { push: false, sms: null },
  job_started: { push: true, sms: null },
  job_delivered: { push: true, sms: null },
  confirm_reminder: { push: true, sms: null },
  cancellation_requested: { push: true, sms: "cancellation_requested" },
  order_cancelled: { push: true, sms: null },
  price_change_requested: { push: true, sms: null },
  provider_withdrew: { push: true, sms: null },
  dispute_opened: { push: true, sms: null },
  rate_provider: { push: false, sms: null },
  document_expiring: { push: true, sms: null },
  purchase_request: { push: true, sms: null },
  purchase_quoted: { push: true, sms: null },
  purchase_accepted: { push: true, sms: null },
  subscription_ending: { push: true, sms: null },
  new_message: { push: true, sms: null },
  first_offer_late: { push: true, sms: null },
  request_uncovered: { push: true, sms: null },
  certificate_approved: { push: true, sms: null },
  // المرحلة ٦ (القرار ٧٧): رد الفريق على رسالة الدعم، وتأخر أول رد، وإلغاء الفريق لطلب.
  ticket_reply: { push: true, sms: null },
  ticket_overdue: { push: true, sms: null },
  request_cancelled_by_staff: { push: true, sms: null },
  // المرحلة ٧ (القرار ٧٨): شي جديد «بانتظار قرار» المالك، ورد المالك للي طلبه.
  owner_approval_needed: { push: true, sms: null },
  owner_decided: { push: true, sms: null },
  // المرحلة ٧ (القرار ٧٨): التقرير الأسبوعي، وتصدير كل البيانات، ونقل الملكية.
  weekly_report: { push: true, sms: null },
  data_exported: { push: true, sms: null },
  owner_transfer_pending: { push: true, sms: null },
  owner_transfer_ready: { push: true, sms: null },
  owner_transfer_done: { push: true, sms: null },
  owner_transfer_cancelled: { push: true, sms: null },
} as const satisfies Record<string, { push: boolean; sms: "first_offer" | "offer_accepted" | "cancellation_requested" | null }>;
export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;
export const NOTIFICATION_EVENT_IDS = Object.keys(NOTIFICATION_EVENTS) as NotificationEvent[];

/** وين يودّي التنبيه لما ينضغط. */
export type NotificationLink =
  | { screen: "request"; id: string }
  | { screen: "provider_request"; id: string }
  | { screen: "provider_job"; id: string }
  | { screen: "purchase"; id: string }
  | { screen: "seller_purchase"; id: string }
  | { screen: "store" }
  | { screen: "provider_account" }
  | { screen: "admin_late" }
  | { screen: "ticket"; id: string }
  | { screen: "admin_ticket"; id: string }
  | { screen: "owner" }
  | { screen: "owner_transfer" }
  | { screen: "admin_settings" };

/** النص بالعربي والإنجليزي. {n} و{title} تتعبّى من بيانات التنبيه. نبرة BRAND.md: مختصرة ومحددة. */
export const NOTIFICATION_TEXT: Record<NotificationEvent, { ar: string; en: string }> = {
  new_request: { ar: "طلب جديد في قسمك: {title}", en: "New request in your category: {title}" },
  direct_request: {
    ar: "عميل تعاملت معه يطلبك أنت: {title}. أرسل عرضك قبل ما ينفتح للكل.",
    en: "A customer you've worked with asked for you: {title}. Send your offer before it opens to everyone.",
  },
  first_offer: { ar: "وصلك أول عرض على طلب {title}", en: "First offer on your {title} request" },
  more_offers: { ar: "وصلتك عروض جديدة على طلب {title}", en: "New offers on your {title} request" },
  approval_needed: { ar: "عرض مرشّح ينتظر موافقتك على طلب {title}", en: "A nominated offer awaits your approval: {title}" },
  offer_accepted: {
    ar: "انقبل عرضك على طلب {title}. راسل العميل من صفحة الطلب وابدأ.",
    en: "Your offer on {title} was accepted. Message the customer from the job page and start.",
  },
  offer_not_selected: { ar: "العميل اختار عرض ثاني على طلب {title}.", en: "The customer chose another offer on {title}." },
  job_started: { ar: "المزوّد بدأ تنفيذ طلب {title}", en: "The provider started your {title} request" },
  job_delivered: { ar: "المزوّد خلّص طلب {title}. أكّد الاستلام.", en: "The provider finished {title}. Confirm receipt." },
  confirm_reminder: { ar: "تذكير: أكّد استلام طلب {title}", en: "Reminder: confirm receipt of {title}" },
  cancellation_requested: { ar: "العميل يطلب إلغاء طلب {title}. رد عليه.", en: "The customer asks to cancel {title}. Please respond." },
  order_cancelled: { ar: "العميل ألغى طلب {title}", en: "The customer cancelled {title}" },
  price_change_requested: { ar: "المزوّد يطلب تعديل سعر طلب {title}", en: "The provider asks to change the price of {title}" },
  provider_withdrew: { ar: "المزوّد اعتذر عن طلب {title}. اختر عرض ثاني.", en: "The provider withdrew from {title}. Choose another offer." },
  dispute_opened: { ar: "انفتح بلاغ على طلب {title}. خدمة العملاء بتتواصل معك.", en: "A report was opened on {title}. Customer support will contact you." },
  rate_provider: { ar: "اكتمل طلب {title}. قيّم المزوّد.", en: "{title} is complete. Rate the provider." },
  document_expiring: { ar: "مستند {title} ينتهي خلال {n} يوم. ارفع النسخة الجديدة.", en: "Your {title} document expires in {n} days. Upload the new one." },
  purchase_request: { ar: "وصلك طلب شراء على {title}", en: "New purchase request for {title}" },
  purchase_quoted: { ar: "رد المصنع على طلبك: {title}", en: "The factory replied to your request: {title}" },
  purchase_accepted: { ar: "المشتري قبل ردك على {title}. تواصل معه.", en: "The buyer accepted your reply on {title}. Contact them." },
  subscription_ending: {
    ar: "اشتراكك في السوق ينتهي خلال {n} يوم. جدّده عشان ما تختفي منتجاتك.",
    en: "Your market subscription ends in {n} days. Renew it to keep your products live.",
  },
  // بدون نص الرسالة نفسها: التنبيه يظهر على قفل الشاشة، والمحادثة خاصة.
  new_message: { ar: "رسالة جديدة في طلب {title}", en: "New message on {title}" },
  first_offer_late: { ar: "ما وصل أي عرض على طلب {title}. تواصل مع العميل.", en: "No offers yet on {title}. Contact the customer." },
  request_uncovered: {
    ar: "طلب {title} باشتراطات ما يغطيها أي مزوّد موثّق. دوّر مزوّد أو تواصل مع العميل.",
    en: "Request {title} has requirements no verified provider covers. Find a provider or contact the customer.",
  },
  // شهادة اختيارية انقبلت (القرار ٧٥): تفتح للمزوّد طلبات تشترطها.
  certificate_approved: {
    ar: "انقبلت شهادتك، وصار يوصلك الطلبات اللي تشترطها.",
    en: "Your certificate was approved. You'll now get requests that require it.",
  },
  ticket_reply: { ar: "ردّينا على رسالتك: {title}", en: "We replied to your message: {title}" },
  ticket_overdue: { ar: "رسالة دعم تنتظر أول رد من وقت طويل: {title}", en: "A support message is waiting too long for a first reply: {title}" },
  request_cancelled_by_staff: {
    ar: "فريق المنصة ألغى طلب {title}. لو عندك سؤال، اكتب لنا من «مساعدة».",
    en: "The platform team cancelled {title}. If you have a question, write to us from Help.",
  },
  owner_approval_needed: { ar: "ينتظر قرارك: {title}", en: "Waiting for your decision: {title}" },
  owner_decided: { ar: "المالك رد على طلبك: {title}", en: "The owner answered your request: {title}" },
  weekly_report: { ar: "تقرير الأسبوع: {title}", en: "Weekly report: {title}" },
  // ينبّه المالك نفسه: لو أحد دخل بحسابه وصدّر، يدري.
  data_exported: {
    ar: "انطلب تصدير كل بيانات المنصة {title}. لو ما طلبته أنت، تواصل مع المبرمج فورًا.",
    en: "A full data export was requested {title}. If it wasn't you, contact the developer now.",
  },
  owner_transfer_pending: {
    ar: "طلب نقل ملكية المنصة إلى {title} ينتظر. تقدر تلغيه من لوحة المالك خلال {n} ساعة.",
    en: "Ownership transfer to {title} is pending. You can cancel it from the owner dashboard within {n} hours.",
  },
  owner_transfer_ready: {
    ar: "صار تقدر تأكّد استلام ملكية المنصة. افتح لوحة الإدارة.",
    en: "You can now confirm taking over the platform. Open the admin panel.",
  },
  owner_transfer_done: { ar: "انتقلت ملكية المنصة: {title}", en: "Platform ownership transferred: {title}" },
  owner_transfer_cancelled: { ar: "انلغى طلب نقل ملكية المنصة.", en: "The ownership transfer was cancelled." },
};

/**
 * نص التنبيه بالبيانات. override: نص بديل كتبه الفريق من اللوحة (content.ts، القرار ٧٧)، وإلا الافتراضي.
 * replaceAll: البديل ممكن يذكر {title} أكثر من مرة.
 */
export function notificationText(
  event: NotificationEvent,
  data: { title?: string; n?: number },
  locale: "ar" | "en",
  override?: { ar: string; en: string },
): string {
  return (override?.[locale] ?? NOTIFICATION_TEXT[event][locale]).replaceAll("{title}", data.title ?? "").replaceAll("{n}", String(data.n ?? ""));
}

/** تفضيلات المستخدم: الرسائل النصية وإشعارات الجوال، وأحداث مكتومة. داخل التطبيق دائمًا يظهر. */
export const notificationPrefsBody = z
  .object({
    sms: z.boolean(),
    push: z.boolean(),
    muted: z.array(z.enum(NOTIFICATION_EVENT_IDS as [NotificationEvent, ...NotificationEvent[]])).max(NOTIFICATION_EVENT_IDS.length),
  })
  .strict();
export type NotificationPrefs = z.infer<typeof notificationPrefsBody>;

export const markReadBody = z.object({ ids: z.array(z.string().uuid()).max(200).optional() }).strict();

/** رمز إشعارات Expo للجهاز. */
export const pushTokenBody = z
  .object({ token: z.string().regex(/^ExponentPushToken\[[A-Za-z0-9_-]{10,100}\]$/, "token_invalid"), platform: z.enum(["ios", "android"]) })
  .strict();

/** الانتظار قبل إعادة المحاولة بعد فشل الإرسال (دقائق): ١ ثم ٥ ثم ٣٠ ثم ساعتين. بعدها «فشل» نهائيًا. */
export const NOTIFY_RETRY_MINUTES = [1, 5, 30, 120] as const;
