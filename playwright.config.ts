// اختبارات المتصفح (من أول الحلقة لآخرها) على النسخة التجريبية المبنية.
// تشتغل بالأمر: pnpm build:web && pnpm e2e   (أول مرة: pnpm exec playwright install chromium)
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  // كل اختبار يبدأ من بيانات تجريبية نظيفة (سياق متصفح جديد = sessionStorage فاضي).
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // مرة إعادة وحدة في GitHub بس، عشان لو تأخّر الجهاز ما يطلع فشل كاذب. على جهازك: بدون إعادة.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: "ar-SA",
    timezoneId: "Asia/Riyadh",
    // لو فشل: صورة وتسجيل لآخر لحظة في test-results/ (تنرفع في GitHub مع الفشل).
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
