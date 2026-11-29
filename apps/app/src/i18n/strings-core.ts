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

  photosTitle: "الصور",
  photoAdd: "أضف صورة",
  photoUploading: "جاري التجهيز",
  photoOpen: "افتح الصورة",
  photoClose: "سكّر الصورة",
  photoRemove: "احذف الصورة {n}",
  photoHint: "حتى {max} صور تساعد المزوّد يسعّر بدقة. لا تصوّر رقم جوالك أو لوحة المصنع.",
  photosFailed: "ما ارتفعت {n} من الصور. أضفها من هنا.",
  photosCount: "{n} صور مع الطلب",
  disputeRequestPhotos: "صور العميل مع الطلب",
  disputeStartPhotos: "صور المزوّد قبل البدء",
  disputeDeliveryPhotos: "صور المزوّد بعد التنفيذ",
  disputePhotosLogged: "كل فتح لصورة ينسجل في سجل الإجراءات.",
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

  photosTitle: "Photos",
  photoAdd: "Add photo",
  photoUploading: "Preparing",
  photoOpen: "Open photo",
  photoClose: "Close photo",
  photoRemove: "Remove photo {n}",
  photoHint: "Up to {max} photos help providers quote accurately. Don't show your phone number or factory sign.",
  photosFailed: "{n} photo(s) didn't upload. Add them here.",
  photosCount: "{n} photo(s) attached",
  disputeRequestPhotos: "Customer photos with the request",
  disputeStartPhotos: "Provider photos before starting",
  disputeDeliveryPhotos: "Provider photos after the job",
  disputePhotosLogged: "Every photo opened is recorded in the audit log.",
};
