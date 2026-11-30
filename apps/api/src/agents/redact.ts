// إخفاء البيانات الشخصية من النص قبل ما يطلع لخدمة الذكاء الاصطناعي (القرار ٦٠ و٦٤، PDPL).
// نص الطلب نفسه مسموح، بس لو كتب العميل جواله أو هويته أو آيبانه أو إيميله بالغلط، نشيلها.
// الأرقام العربية (٠١٢٣) والفارسية تتحوّل لإنجليزية أول، عشان ما تفلت من الفحص.

export type RedactionKind = "phone" | "national_id" | "iban" | "email";

const ARABIC_INDIC = /[٠-٩۰-۹]/g;

function toAsciiDigits(text: string): string {
  return text.replace(ARABIC_INDIC, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

// الترتيب مهم: الآيبان أول (فيه أرقام طويلة)، ثم الجوال، ثم الهوية.
const PATTERNS: { kind: RedactionKind; re: RegExp; mask: string }[] = [
  { kind: "email", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, mask: "[إيميل]" },
  // آيبان سعودي: SA + ٢٢ رقم، ممكن بمسافات.
  { kind: "iban", re: /\bSA\s?(?:\d\s?){22}\b/gi, mask: "[آيبان]" },
  // جوال سعودي: 05XXXXXXXX أو 5XXXXXXXX أو +9665 / 009665 / 9665، ممكن بمسافات أو شرطات.
  { kind: "phone", re: /(?<!\d)(?:(?:\+|00)?966[\s-]?|0)?5(?:[\s-]?\d){8}(?!\d)/g, mask: "[جوال]" },
  // هوية وطنية (تبدأ بـ ١) أو إقامة (تبدأ بـ ٢): ١٠ أرقام.
  { kind: "national_id", re: /(?<!\d)[12]\d{9}(?!\d)/g, mask: "[هوية]" },
];

export function redactPersonalData(text: string): { text: string; found: RedactionKind[] } {
  let out = toAsciiDigits(text);
  const found: RedactionKind[] = [];
  for (const p of PATTERNS) {
    out = out.replace(p.re, () => {
      found.push(p.kind);
      return p.mask;
    });
  }
  return { text: out, found };
}
