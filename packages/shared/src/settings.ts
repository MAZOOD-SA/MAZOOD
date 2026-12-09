// إعدادات المنصة: كل قيمة رقمية تتحكم في الطلبات والعروض. تنحفظ في جدول settings بقاعدة البيانات،
// فتتغيّر بدون مبرمج (بالأمر pnpm api:set-setting الحين، ومن لوحة الإدارة في المرحلة ٦).
// القيم هنا هي المقترحة في docs/plans/phase-4.md (القسم ٣)، ونرجع لها لو ما فيه قيمة محفوظة.
import { DEFAULT_MARKET_SETTINGS, marketSettingsSchema } from "./market.ts";
import { z } from "zod";
import { cancellationPolicySchema, DEFAULT_CANCELLATION_POLICY, upgradeCancellationPolicy } from "./cancellation.ts";
import { commitmentSettingsSchema, DEFAULT_COMMITMENT_SETTINGS } from "./commitment.ts";
import { rolePermissionsSchema } from "./staff.ts";
import { aiSettingsSchema, DEFAULT_AI_SETTINGS } from "./ai.ts";
import { CATEGORY_IDS } from "./categories.ts";
import { DEFAULT_HEALTH_ALERTS, DEFAULT_WEEKLY_REPORT, healthAlertsSchema, weeklyReportSettingsSchema } from "./owner.ts";

const hours = (max: number) => z.number().int().min(1).max(max);

export const SETTINGS_SCHEMA = z
  .object({
    /** صلاحية العرض بالساعات (أقصى قيمة يقدر يختارها المزوّد، وهي الافتراضية). سؤال ٤-١. */
    offerValidityHours: hours(24 * 30),
    /** كم يوم يبقى الطلب مفتوح لو ما جاه عرض. سؤال ٤-٣. */
    requestOpenDays: z.number().int().min(1).max(60),
    /** أقصى عدد عروض على الطلب، وبعدها يختفي من الطلبات المتاحة. سؤال ٤-٣. */
    maxOffersPerRequest: z.number().int().min(1).max(50),
    /** «اطلب من نفس المزوّد» (القرار ٦٧): كم دقيقة يبقى الطلب عند المزوّد المختار بس، وبعدها ينفتح للكل. */
    directRequestMinutes: z
      .number()
      .int()
      .min(15)
      .max(24 * 60),
    /**
     * تنبيه الفريق لما يتأخر أول عرض (القرار ٦٩): بعد كم دقيقة دوام بدون أي عرض. صفر = مقفول.
     * والدوام من workStartHour إلى workEndHour بتوقيت الرياض (كل الأيام).
     */
    firstOfferAlertMinutes: z
      .number()
      .int()
      .min(0)
      .max(24 * 60),
    /** تذاكر الدعم (القرار ٧٧): هدف أول رد بدقائق الدوام. بعده تطلع التذكرة متأخرة وينبلّغ المدير العام. صفر = بدون هدف. */
    ticketResponseMinutes: z
      .number()
      .int()
      .min(0)
      .max(7 * 24 * 60),
    workStartHour: z.number().int().min(0).max(23),
    workEndHour: z.number().int().min(1).max(24),
    /**
     * وضع التجربة (القرار ٧١): الأقسام المفتوحة للطلبات الجديدة. الباقي يظهر «قريبًا».
     * الافتراضي كلها، وفي التجربة قسم واحد (توصية المجلس: النقل والمعدات). قسم واحد بالأقل.
     */
    openCategories: z
      .array(z.enum(CATEGORY_IDS as [string, ...string[]]))
      .min(1)
      .max(CATEGORY_IDS.length)
      .refine((a) => new Set(a).size === a.length, "duplicate_category"),
    /** بعد «تم التنفيذ» بكم ساعة يكتمل الطلب تلقائيًا لو المصنع ما أكّد ولا فتح بلاغ. سؤال ١٨. */
    autoConfirmHours: hours(24 * 14),
    /** تذكير المصنع بتأكيد الاستلام (ساعات بعد «تم التنفيذ»). */
    confirmReminderHours: z.array(hours(24 * 14)).max(5),
    /**
     * سياسة الإلغاء ورسومه (سؤال ١٥): الشرح كامل في cancellation.ts. قبل القبول دائمًا مجاني.
     * بعد البدء: «طلب إلغاء» يرد عليه المزوّد خلال responseHours، وإلا يتحوّل بلاغ.
     * الرسوم كلها صفر لين يقرر المالك. السياسة تنحفظ مع الطلب وقت القبول، فتغييرها ما يأثّر على طلب قديم.
     * (الشكل القديم { responseHours, feeHalalas } ينقرى ويترقّى تلقائيًا.)
     */
    cancellation: z.preprocess(upgradeCancellationPolicy, cancellationPolicySchema),
    /** الأحداث اللي توصل برسالة نصية (لها تكلفة). الباقي إشعار وتنبيه داخل التطبيق. سؤال ١٩. */
    smsEvents: z.array(z.enum(["first_offer", "offer_accepted", "cancellation_requested"])).max(3),
    /** رقم «التزم بـ X من Y طلب» في بطاقة العرض: تشغيل وإيقاف، والمدة بالأشهر، والحد الأدنى (القرار ٣٣). */
    commitment: commitmentSettingsSchema,
    /**
     * الفرد ما يرفع طلب إلا بعد ما تتأكد هويته (نفاذ، القرار ٤٢). مقفول الحين لأن ربط نفاذ يحتاج
     * سجل الشركة وموافقة «علم»، وقبله الفحص بصيغة الرقم بس. لما يجهز الربط: يتفعّل بأمر واحد.
     */
    individualRequiresVerifiedIdentity: z.boolean(),
    /** سوق منتجات المصانع: مين يشتري، والفترة المجانية، والعمولة، وفتح الصفحة العامة (market.ts). */
    market: marketSettingsSchema,
    /**
     * تعديلات المالك على صلاحيات الأدوار (شاشة «الصلاحيات»، صلاحية permissions.manage).
     * فاضي = الجدول الافتراضي في staff.ts. المالك عنده كل شي دائمًا، والمقفولة ما تتغيّر (resolvePermissions).
     */
    rolePermissions: rolePermissionsSchema,
    /** الوكلاء: تشغيل وإيقاف، والحد الشهري للتكلفة بالهللة (القرار ٦٤). الحد للمالك بس. */
    ai: aiSettingsSchema,
    /** لوحة المالك (القرار ٧٨): متى رقم «صحة المنصة» يطلع بلون تنبيه. */
    healthAlerts: healthAlertsSchema,
    /**
     * الاسترجاع المالي اللي فوق هذا المبلغ (بالهللة) يحتاج موافقة المالك («بانتظار قرارك»). صفر = كل استرجاع.
     * للمالك بس (قرار فلوس مثل العمولة). التنفيذ نفسه مع الفوترة (المرحلة ٥، القرار ٥٠).
     */
    refundApprovalHalalas: z.number().int().min(0).max(100_000_000),
    /** التقرير الأسبوعي للمالك (القرار ٧٨): اليوم والساعة بتوقيت الرياض، وتشغيل وإيقاف. */
    weeklyReport: weeklyReportSettingsSchema,
  })
  .strict();

export type Settings = z.infer<typeof SETTINGS_SCHEMA>;
export type SettingKey = keyof Settings;
export const SETTING_KEYS = Object.keys(SETTINGS_SCHEMA.shape) as SettingKey[];

export const SETTING_DEFAULTS: Settings = {
  offerValidityHours: 48,
  requestOpenDays: 7,
  maxOffersPerRequest: 10,
  directRequestMinutes: 60,
  firstOfferAlertMinutes: 120,
  ticketResponseMinutes: 240,
  workStartHour: 8,
  workEndHour: 20,
  openCategories: [...CATEGORY_IDS],
  autoConfirmHours: 72,
  confirmReminderHours: [24, 48],
  cancellation: DEFAULT_CANCELLATION_POLICY,
  smsEvents: ["first_offer", "offer_accepted", "cancellation_requested"],
  commitment: DEFAULT_COMMITMENT_SETTINGS,
  individualRequiresVerifiedIdentity: false,
  market: DEFAULT_MARKET_SETTINGS,
  rolePermissions: {},
  ai: DEFAULT_AI_SETTINGS,
  healthAlerts: DEFAULT_HEALTH_ALERTS,
  refundApprovalHalalas: 100_000,
  weeklyReport: DEFAULT_WEEKLY_REPORT,
};
