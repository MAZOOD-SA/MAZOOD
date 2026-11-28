// نصوص صفحة الهبوط (/welcome): للزوار والمشترين والمستثمرين قبل الدخول.
// النبرة حسب brand/BRAND.md: جمل قصيرة ومحددة، والأزرار تبدأ بفعل، وبدون مبالغة ولا أرقام غير حقيقية.
// أرقام التجربة تنضاف هنا لما تتوفر من سدير (خارطة الطريق، المرحلة ج). لا تكتب أرقام تقديرية.

export const landingAr = {
  landingEyebrow: "مدينة سدير للصناعة والأعمال",
  landingTitle: "كل خدمات مصنعك من مكان واحد",
  landingSubtitle: "ارفع طلبك، وتوصلك عروض من مزوّدين موثّقين، واختر الأنسب. وبعد التنفيذ توصلك فاتورة وحدة.",
  landingCta: "اطلب عرض",
  landingProviderCta: "سجّل كمزوّد",
  landingSignIn: "ادخل",
  landingHeroMediaLabel: "مكان الفيديو الرئيسي",

  landingStepsTitle: "كيف تشتغل",
  landingStep1Title: "ارفع طلبك",
  landingStep1Body: "اختر القسم واكتب وش تحتاج. ما ياخذ أكثر من دقيقة.",
  landingStep2Title: "قارن العروض",
  landingStep2Body: "المزوّدين الموثّقين يرسلون السعر والمدة ووش يشمل العرض.",
  landingStep3Title: "اقبل وتابع",
  landingStep3Body: "اقبل عرض واحد، وتابع التنفيذ، وحمّل فاتورتك.",

  landingCategoriesTitle: "الأقسام",

  landingTrustTitle: "ليش مزوّد",
  landingTrustVerifiedTitle: "مزوّدين موثّقين",
  landingTrustVerifiedBody: "نراجع السجل التجاري والهوية والمستندات قبل ما يرسل المزوّد أي عرض.",
  landingTrustInvoiceTitle: "فاتورة موحّدة",
  landingTrustInvoiceBody: "فاتورة وحدة من مزوّد لكل طلب، بدل فواتير متفرقة من كل جهة.",
  landingTrustMarketTitle: "سوق المصانع",
  landingTrustMarketBody: "اشترِ منتجات المصانع بسعر الجملة من نفس الحساب.",

  landingFinalTitle: "جاهز تطلب؟",
  landingFinalBody: "ادخل برقم جوالك وارفع أول طلب.",
  landingFooter: "مزوّد · سدير",
};

export type LandingKey = keyof typeof landingAr;

export const landingEn: Record<LandingKey, string> = {
  landingEyebrow: "Sudair City for Industry and Business",
  landingTitle: "Every service your factory needs, in one place",
  landingSubtitle: "Post a request, get offers from verified providers, and pick the best. After the job, you get one invoice.",
  landingCta: "Request a quote",
  landingProviderCta: "Join as a provider",
  landingSignIn: "Sign in",
  landingHeroMediaLabel: "Hero video placeholder",

  landingStepsTitle: "How it works",
  landingStep1Title: "Post a request",
  landingStep1Body: "Pick a category and describe what you need. It takes a minute.",
  landingStep2Title: "Compare offers",
  landingStep2Body: "Verified providers send their price, timing and what the offer includes.",
  landingStep3Title: "Accept and track",
  landingStep3Body: "Accept one offer, track the job, and download your invoice.",

  landingCategoriesTitle: "Categories",

  landingTrustTitle: "Why Mazood",
  landingTrustVerifiedTitle: "Verified providers",
  landingTrustVerifiedBody: "We check the commercial registration, ID and documents before a provider can send any offer.",
  landingTrustInvoiceTitle: "One invoice",
  landingTrustInvoiceBody: "One invoice from Mazood per request, instead of scattered invoices from every vendor.",
  landingTrustMarketTitle: "Factory market",
  landingTrustMarketBody: "Buy factory products at wholesale prices from the same account.",

  landingFinalTitle: "Ready to request?",
  landingFinalBody: "Sign in with your mobile number and post your first request.",
  landingFooter: "Mazood · Sudair",
};
