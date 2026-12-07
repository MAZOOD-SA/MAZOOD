// الحلقة الأساسية من أولها لآخرها، في متصفح حقيقي، على النسخة التجريبية (docs/product.md):
// العميل يرفع طلب ← المزوّد يرسل عرض ← العميل يقبل ← محادثة ← بدأ التنفيذ ← تم التنفيذ ← تأكيد الاستلام ← التقييم.
// لو انكسرت أي خطوة منها (زر اختفى، أو حالة ما تغيّرت، أو خطأ في الصفحة) يفشل الاختبار ويطلع أحمر في GitHub.
//
// النسخة التجريبية تحفظ بياناتها في sessionStorage للتبويب، فالتنقّل بين «ادخل كمنشأة» و«ادخل كمزوّد»
// في نفس الصفحة يشوف نفس الطلب، وكل اختبار يبدأ من بيانات نظيفة (سياق متصفح جديد).
import { expect, test, type Page } from "@playwright/test";

// نص فريد للطلب: نلقى به الطلب عند المزوّد بين طلبات البيانات التجريبية.
const DETAILS = "سطحة ٢٠ طن لنقل قوالب حديد من المصنع إلى ميناء الدمام (اختبار آلي)";
const PROVIDER = "مؤسسة الأمانة للخدمات"; // المزوّد التجريبي (apps/app/src/demo/server.ts)
const PRICE = "1800";

/** يدخل بحساب تجريبي. لو فيه أحد داخل، يطلع أول (من القائمة الجانبية أو من «حسابي» في الجوال). */
async function signInAs(page: Page, who: "ادخل كمنشأة" | "ادخل كمزوّد") {
  await page.goto("/login");
  const demoButton = page.getByRole("button", { name: who });
  const signOut = page.getByRole("button", { name: "تسجيل الخروج" });
  await expect(demoButton.or(signOut).first()).toBeVisible();
  if (!(await demoButton.isVisible())) {
    await signOut.first().click();
    await expect(demoButton).toBeVisible();
  }
  await demoButton.click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** يضغط زر في الشاشة، ولو طلع مربع تأكيد يضغط نفس الإجراء فيه. */
async function act(page: Page, name: string, confirm = name) {
  await page.getByRole("button", { name, exact: true }).last().click();
  // مربع التأكيد يطلع بحركة، فننتظره شوي. الإجراءات اللي بدون تأكيد تكمل بعد المهلة.
  const dialog = page.getByRole("dialog");
  const asked = await dialog
    .waitFor({ state: "visible", timeout: 2_000 })
    .then(() => true)
    .catch(() => false);
  if (asked) await dialog.getByRole("button", { name: confirm, exact: true }).click();
}

test("العميل يرفع طلب، والمزوّد يرسل عرض، والطلب يكتمل بالتقييم", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // ١. العميل يرفع الطلب.
  await signInAs(page, "ادخل كمنشأة");
  await page.goto("/request/new");
  await page.getByRole("button", { name: "نقل ومعدات" }).click();
  await page.getByRole("textbox", { name: "التفاصيل" }).fill(DETAILS);
  await page.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(page).toHaveURL(/\/request\/r\w+/);
  await expect(page.getByText("بانتظار العروض")).toBeVisible();
  const requestUrl = new URL(page.url()).pathname;

  // ٢. المزوّد يلقى الطلب في «الطلبات المتاحة» ويرسل عرض.
  await signInAs(page, "ادخل كمزوّد");
  await page.goto("/provider/requests");
  await page.getByRole("button", { name: new RegExp(escape(DETAILS)) }).click();
  await page.getByRole("textbox", { name: "السعر بالريال (قبل الضريبة)" }).fill(PRICE);
  // «وش يشمل سعرك؟»: نختار «يشمل» لكل بند.
  for (const radio of await page.getByRole("radio", { name: "يشمل", exact: true }).all()) await radio.click();
  await page.getByRole("button", { name: "أرسل العرض" }).click();
  await expect(page.getByText("وصل عرضك للعميل")).toBeVisible();

  // ٣. العميل يشوف العرض ويقبله.
  await signInAs(page, "ادخل كمنشأة");
  await page.goto(requestUrl);
  await expect(page.getByText("١٬٨٠٠ ر.س").first()).toBeVisible();
  await act(page, `اقبل عرض ${PROVIDER}`, "قبول العرض");
  await expect(page.getByText("مقبول، ما بدأ")).toBeVisible();

  // ٤. المحادثة تنفتح بعد القبول: العميل يكتب للمزوّد.
  await page.getByRole("textbox", { name: "رسالتك" }).fill("البوابة رقم ٢، الساعة ٧ الصبح.");
  await page.getByRole("button", { name: "أرسل", exact: true }).click();
  await expect(page.getByText("البوابة رقم ٢، الساعة ٧ الصبح.")).toBeVisible();

  // ٥. المزوّد يبدأ التنفيذ ثم يسلّم.
  await signInAs(page, "ادخل كمزوّد");
  await page.goto("/provider/work");
  await page.getByRole("button", { name: /معدات ثقيلة.*١٬٨٠٠/ }).click();
  await expect(page.getByText("البوابة رقم ٢، الساعة ٧ الصبح.")).toBeVisible();
  await act(page, "بدأت التنفيذ");
  await expect(page.getByText("قيد التنفيذ")).toBeVisible();
  await act(page, "تم التنفيذ");
  await expect(page.getByText("بانتظار تأكيد العميل")).toBeVisible();

  // ٦. العميل يأكّد الاستلام ويقيّم المزوّد.
  await signInAs(page, "ادخل كمنشأة");
  await page.goto(requestUrl);
  await expect(page.getByText("بانتظار تأكيدك")).toBeVisible();
  await act(page, "تأكيد الاستلام");
  await expect(page.getByText("اكتمل الطلب").first()).toBeVisible();
  await expect(page.getByText(`قيّم ${PROVIDER}`)).toBeVisible();
  await page.getByRole("button", { name: "٥ من ٥" }).click();
  await page.getByRole("button", { name: "أرسل التقييم" }).click();
  // بعد التقييم تختفي خانة «قيّم» (تقييم وحد لكل طلب)، ويبقى «اطلب منه مرة ثانية».
  await expect(page.getByText(`قيّم ${PROVIDER}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: `اطلب من ${PROVIDER} مرة ثانية` })).toBeVisible();

  // ولا خطأ جافاسكربت واحد طول الرحلة.
  expect(pageErrors).toEqual([]);
});

// اشتراطات الطلب (القرار ٧٤): الطلب يوصل بس للمزوّد اللي شهادته المقبولة تغطي الاشتراط.
const REQ_DETAILS = "سطحة لنقل معدات ثقيلة مع تأمين على الحمولة (اختبار اشتراطات آلي)";

test("طلب باشتراط: يوصل للي شهادته تغطيه بس، والمزوّد يفتحه برفع الشهادة", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  // ١. العميل يرفع طلب نقل باشتراط «تأمين على الحمولة»، ويشوف الاشتراط وعدد الواصل لهم.
  await signInAs(page, "ادخل كمنشأة");
  await page.goto("/request/new");
  await page.getByRole("button", { name: "نقل ومعدات" }).click();
  await page.getByRole("checkbox", { name: "تأمين على الحمولة" }).click();
  await page.getByRole("textbox", { name: "التفاصيل" }).fill(REQ_DETAILS);
  await page.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(page).toHaveURL(/\/request\/r\w+/);
  await expect(page.getByText("بانتظار العروض")).toBeVisible();
  await expect(page.getByText("الاشتراطات", { exact: true })).toBeVisible();
  // مزوّدين يغطونه في البيانات التجريبية، فما تطلع بطاقة «ما فيه مزوّد يغطي».
  await expect(page.getByText("ما فيه مزوّد يغطي اشتراطاتك الحين")).toHaveCount(0);

  // ٢. المزوّد التجريبي ما عنده الشهادة: الطلب ما يظهر له.
  await signInAs(page, "ادخل كمزوّد");
  await page.goto("/provider/requests");
  await expect(page.getByText("مؤسسة الأمانة للخدمات").or(page.getByRole("button").first()).first()).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(escape(REQ_DETAILS)) })).toHaveCount(0);

  // ٣. يرفع شهادة «تأمين على الحمولة» (تُقبل فورًا في التجربة) ويرجع يلقى الطلب ويرسل عرض.
  await page.goto("/provider/upload?docType=cargo_insurance");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "اختر الملف" }).click();
  await (await chooser).setFiles({ name: "cargo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await page.getByRole("textbox", { name: "تاريخ الانتهاء (ميلادي)" }).fill("2030-01-01");
  await page.getByRole("button", { name: "ارفع المستند" }).click();
  await page.goto("/provider/requests");
  await page.getByRole("button", { name: new RegExp(escape(REQ_DETAILS)) }).click();
  // في الجوال تبقى بطاقة القائمة تحت شاشة الطلب (مخفية)، فنختار الظاهر بس.
  await expect(page.getByText("العميل يشترط").locator("visible=true").first()).toBeVisible();
  await page.getByRole("textbox", { name: "السعر بالريال (قبل الضريبة)" }).fill(PRICE);
  for (const radio of await page.getByRole("radio", { name: "يشمل", exact: true }).all()) await radio.click();
  await page.getByRole("button", { name: "أرسل العرض" }).click();
  await expect(page.getByText("وصل عرضك للعميل")).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("طلب باشتراط ما يغطيه أحد: يرتفع مع بطاقة تنبيه صريحة", async ({ page }) => {
  await signInAs(page, "ادخل كمنشأة");
  await page.goto("/request/new");
  await page.getByRole("button", { name: "نقل ومعدات" }).click();
  await page.getByRole("checkbox", { name: "سائق برخصة نقل ثقيل" }).click();
  await page.getByRole("textbox", { name: "التفاصيل" }).fill("سطحة بسائق برخصة نقل ثقيل لمعدة وزنها ٤٠ طن (اختبار آلي)");
  await page.getByRole("button", { name: "إرسال الطلب" }).click();
  await expect(page).toHaveURL(/\/request\/r\w+/);
  await expect(page.getByText("ما فيه مزوّد يغطي اشتراطاتك الحين")).toBeVisible();
});

/** يهرّب الأقواس وغيرها عشان النص ينفع داخل RegExp. */
function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
