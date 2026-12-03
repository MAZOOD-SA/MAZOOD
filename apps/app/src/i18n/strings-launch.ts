// نصوص بنود جاهزية الإطلاق ج٣–ج٦ (docs/plans/launch-readiness.md):
// مدة استقبال العروض (القرار ٦٨)، وغيرها لما تنضاف.
// النبرة حسب brand/BRAND.md: مختصرة ومحددة، والأزرار تبدأ بفعل.
export const launchAr = {
  offerWindowTitle: "مدة استقبال العروض",
  offerWindowOpen: "بدون تحديد",
  offerWindow2h: "ساعتين",
  offerWindowToday: "لين آخر اليوم",
  offerWindowFirst3: "أول ٣ عروض",
  offerWindowHint: "المزوّدين يشوفون المدة ويردون أسرع. ولو خلصت وما جاك عرض، يبقى الطلب مفتوح.",
  offersUntilLabel: "يستقبل عروض لين",
  offerLimitLabel: "يستقبل عروض",
  offerLimitValue: "أول {n} عروض",
  errOffersClosed: "العميل قفل استقبال العروض على هذا الطلب.",
};

export const launchEn: Record<keyof typeof launchAr, string> = {
  offerWindowTitle: "How long to take offers",
  offerWindowOpen: "No limit",
  offerWindow2h: "2 hours",
  offerWindowToday: "Until end of day",
  offerWindowFirst3: "First 3 offers",
  offerWindowHint: "Providers see the deadline and reply faster. If it ends with no offers, the request stays open.",
  offersUntilLabel: "Taking offers until",
  offerLimitLabel: "Taking offers",
  offerLimitValue: "First {n} offers",
  errOffersClosed: "The customer has stopped taking offers on this request.",
};
