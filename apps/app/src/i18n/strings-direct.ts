// نصوص «اطلب من نفس المزوّد» (القرار ٦٧): اختيار المزوّد في الطلب الجديد، وحالة الطلب، و«طلب لك» عند المزوّد.
// النبرة حسب brand/BRAND.md: مختصرة ومحددة، والأزرار تبدأ بفعل.
export const directAr = {
  reorderFrom: "اطلب من {provider} مرة ثانية",
  directSection: "لمين يروح الطلب؟",
  directAll: "كل المزوّدين",
  directHint: "يروح للمزوّد اللي تختاره أول لمدة قصيرة. وإذا ما رد، ينفتح لكل المزوّدين الموثّقين.",
  directPending: "طلبك عند {provider} لين {until}. بعدها ينفتح لكل المزوّدين الموثّقين.",
  errDirectUnavailable: "هذا المزوّد ما يقدر يستقبل الطلب الحين. أرسله لكل المزوّدين.",
  forYou: "طلب لك",
  forYouHint: "عميل تعاملت معه اختارك. الطلب عندك بس لين {until}، وبعدها ينفتح للكل.",
  setDirectMinutes: "مدة الطلب عند المزوّد المختار (دقيقة)",
};

export const directEn: Record<keyof typeof directAr, string> = {
  reorderFrom: "Request {provider} again",
  directSection: "Who gets the request?",
  directAll: "All providers",
  directHint: "It goes to the provider you pick first, for a short time. If they don't reply, it opens to all verified providers.",
  directPending: "Your request is with {provider} until {until}. Then it opens to all verified providers.",
  errDirectUnavailable: "This provider can't take the request right now. Send it to all providers.",
  forYou: "For you",
  forYouHint: "A customer you've worked with picked you. It's yours alone until {until}, then it opens to everyone.",
  setDirectMinutes: "Time with the chosen provider (minutes)",
};
