// نصوص مراقبة الأخطاء (القرار ٧٣): الرقم المرجعي في رسالة الخطأ، وشاشة «صار خلل»، وصفحة «الأخطاء» في اللوحة.
// النبرة حسب brand/BRAND.md: مختصرة ومحددة، والأزرار تبدأ بفعل.
export const opsAr = {
  errorRef: "الرقم المرجعي: {ref}",

  crashTitle: "صار خلل في هذي الشاشة",
  crashBody: "انسجّل الخلل عندنا وبنشتغل عليه. جرّب مرة ثانية، ولو تكرر ارجع للرئيسية.",
  crashRetry: "حاول مرة ثانية",
  crashHome: "ارجع للرئيسية",

  navErrors: "الأخطاء",
  "perm.errors.view": "متابعة أخطاء المنصة",
  errorsHint: "أخطاء ما توقعناها في الخادم والشاشات، مجمّعة حسب نوعها. أرسل للمبرمج الخطأ اللي يتكرر أو يأثّر على مستخدمين كثير.",
  errorsEmpty: "ما صار أي خطأ في هذي المدة.",
  errorsRefPlaceholder: "دوّر بالرقم المرجعي (من رسالة العميل)",
  errorsSearch: "دوّر",
  errorsClear: "اعرض الكل",
  errorsDays1: "اليوم",
  errorsDays7: "آخر ٧ أيام",
  errorsDays30: "آخر ٣٠ يوم",
  errorsSourceServer: "الخادم",
  errorsSourceJob: "المهام التلقائية",
  errorsSourceClient: "الشاشات",
  errorsCount: "{n} مرة",
  errorsUsers: "{n} مستخدم",
  errorsLast: "آخر مرة {when}",
  errorsFirst: "أول مرة {when}",
  errorsShowDetails: "اعرض التفاصيل",
  errorsHideDetails: "اخفِ التفاصيل",
};

export const opsEn: Record<keyof typeof opsAr, string> = {
  errorRef: "Reference: {ref}",

  crashTitle: "This screen hit a problem",
  crashBody: "We've logged it and will fix it. Try again, and if it keeps happening go back home.",
  crashRetry: "Try again",
  crashHome: "Go home",

  navErrors: "Errors",
  "perm.errors.view": "Monitor platform errors",
  errorsHint: "Unexpected errors on the server and in the app, grouped by type. Send the developer anything that repeats or affects many users.",
  errorsEmpty: "No errors in this period.",
  errorsRefPlaceholder: "Search by reference (from the customer's message)",
  errorsSearch: "Search",
  errorsClear: "Show all",
  errorsDays1: "Today",
  errorsDays7: "Last 7 days",
  errorsDays30: "Last 30 days",
  errorsSourceServer: "Server",
  errorsSourceJob: "Scheduled jobs",
  errorsSourceClient: "App screens",
  errorsCount: "{n} times",
  errorsUsers: "{n} users",
  errorsLast: "Last {when}",
  errorsFirst: "First {when}",
  errorsShowDetails: "Show details",
  errorsHideDetails: "Hide details",
};
