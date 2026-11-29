// نصوص تحسين الشاشات الأساسية (docs/plans/core-screens.md): أجزاء رفع الطلب، وشارات المقارنة.
// الشارات حقائق رقمية بس («أرخص»، «أسرع»)، وما تقول «الأفضل».

export const coreAr = {
  newPartWhat: "وش تحتاج؟",
  newPartWhere: "وين؟",
  newPartWhen: "متى؟",
  detailsRemaining: "اكتب {n} أحرف زيادة عشان تكون العروض دقيقة.",

  highlightCheapest: "أرخص عرض",
  highlightFastest: "أسرع تنفيذ",
  highlightTopRated: "الأعلى تقييمًا",
  overCheapest: "أغلى بـ {amount} من الأرخص",
};

export type CoreKey = keyof typeof coreAr;

export const coreEn: Record<CoreKey, string> = {
  newPartWhat: "What do you need?",
  newPartWhere: "Where?",
  newPartWhen: "When?",
  detailsRemaining: "Add {n} more characters so quotes are accurate.",

  highlightCheapest: "Lowest price",
  highlightFastest: "Fastest",
  highlightTopRated: "Top rated",
  overCheapest: "+{amount} vs. lowest",
};
