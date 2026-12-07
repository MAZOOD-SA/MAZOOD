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

  // تأخر أول عرض (القرار ٦٩)
  navLate: "تنتظر أول عرض",
  "perm.requests.followup": "متابعة الطلبات بدون عروض",
  lateHint: "طلبات عدّت عليها مدة الدوام بدون أي عرض. اتصل بالعميل، ودوّر مزوّد وخلّه يسجّل. الطلب يطلع من هنا أول ما يوصله عرض.",
  lateEmpty: "ما فيه طلب ينتظر. كل الطلبات جاها عرض.",
  lateCustomer: "العميل: {name}",
  lateSince: "متأخر من {when}",
  lateOpenCustomer: "افتح العميل",
  setFirstOfferAlert: "تنبيه الفريق لو ما جا عرض بعد (دقيقة دوام، صفر = مقفول)",
  setWorkStart: "بداية الدوام (الساعة، توقيت الرياض)",
  setWorkEnd: "نهاية الدوام (الساعة، توقيت الرياض)",

  // «يرد عادةً خلال» (القرار ٧٠)
  respondsInMinutes: "يرد عادةً خلال {n} دقيقة",
  respondsInHours: "يرد عادةً خلال {n} ساعة",

  // وضع التجربة (القرار ٧١)
  categoriesSoon: "قريبًا: {list}",
  errCategoryClosed: "هذا القسم مو مفتوح للحين. اختر قسم ثاني.",
  setOpenCategories: "الأقسام المفتوحة للطلبات (وضع التجربة)",
  setOpenCategoriesHint: "الأقسام اللي تشيلها تظهر للعملاء «قريبًا»، وما يقدرون يرفعون فيها طلب جديد. الطلبات القديمة تكمل عادي.",

  // اشتراطات الطلب (القرار ٧٤)
  reqTitle: "اشتراطات الطلب (اختياري)",
  reqHint: "ما يوصل طلبك إلا لمزوّد عنده مستند موثّق وساري يغطي كل اشتراط تختاره.",
  reqLabel: "الاشتراطات",
  reqUncoveredTitle: "ما فيه مزوّد يغطي اشتراطاتك الحين",
  reqUncoveredBody: "الطلب انرفع، لكن ما فيه مزوّد موثّق يغطي كل اشتراطاتك. نبّهنا الفريق يدوّر لك. وتقدر ترفع طلب جديد بدون بعض الاشتراطات.",
  reqCustomerWants: "العميل يشترط",
  optionalDocsTitle: "شهادات تفتح لك طلبات أكثر",
  optionalDocsHint: "اختيارية ولا تأثر على توثيقك. بعض العملاء يشترطونها، والطلب ما يوصلك إلا لو عندك الشهادة موثّقة وسارية.",
  docOptionalTag: "اختياري",
  errDirectRequirements: "هذا المزوّد ما يغطي اشتراطات طلبك. أرسله لكل المزوّدين أو خفّف الاشتراطات.",
  reqLapsedBadge: "شهادته انتهت",
  reqLapsedWarning: "انتبه: شهادة المزوّد انتهت بعد ما أرسل عرضه، فما يغطي الحين: {names}. تقدر تقبل العرض، بس تأكد منه قبل التنفيذ.",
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

  navLate: "Awaiting first offer",
  "perm.requests.followup": "Follow up requests with no offers",
  lateHint:
    "Requests past the working-hours window with no offers. Call the customer, find a provider and get them signed up. A request leaves this list as soon as it gets an offer.",
  lateEmpty: "Nothing waiting. Every request has an offer.",
  lateCustomer: "Customer: {name}",
  lateSince: "Late since {when}",
  lateOpenCustomer: "Open customer",
  setFirstOfferAlert: "Alert the team if no offer after (working minutes, 0 = off)",
  setWorkStart: "Working day starts (hour, Riyadh time)",
  setWorkEnd: "Working day ends (hour, Riyadh time)",

  respondsInMinutes: "Usually replies within {n} min",
  respondsInHours: "Usually replies within {n} h",

  categoriesSoon: "Coming soon: {list}",
  errCategoryClosed: "This category isn't open yet. Pick another one.",
  setOpenCategories: "Categories open for requests (trial mode)",
  setOpenCategoriesHint: "Categories you remove show as “coming soon” and can't take new requests. Existing requests carry on.",

  reqTitle: "Request requirements (optional)",
  reqHint: "Your request only reaches providers with a verified, valid document covering every requirement you pick.",
  reqLabel: "Requirements",
  reqUncoveredTitle: "No provider covers your requirements right now",
  reqUncoveredBody:
    "Your request is posted, but no verified provider covers all its requirements. We alerted the team to find you one. You can also post a new request with fewer requirements.",
  reqCustomerWants: "The customer requires",
  optionalDocsTitle: "Certificates that open more requests",
  optionalDocsHint:
    "Optional and they don't affect your verification. Some customers require them, and you only see those requests with a verified, valid certificate.",
  docOptionalTag: "Optional",
  errDirectRequirements: "This provider doesn't cover your requirements. Send it to all providers or drop some requirements.",
  reqLapsedBadge: "Certificate expired",
  reqLapsedWarning:
    "Heads up: this provider's certificate expired after they sent the offer, so they no longer cover: {names}. You can still accept, but check with them before the job.",
};
