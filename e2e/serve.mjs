// خادم ملفات صغير للنسخة التجريبية المبنية (apps/app/dist)، يستخدمه Playwright في الاختبارات.
// أي مسار ما له ملف يرجّع index.html، لأن التطبيق يحدد الشاشة من الرابط.
// يشتغل كذا: node e2e/serve.mjs [المنفذ]   (لازم قبله: pnpm build:web)
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const DIST = resolve(import.meta.dirname, "../apps/app/dist");
const PORT = Number(process.argv[2] ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".ttf": "font/ttf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
};

if (!existsSync(DIST)) {
  console.error("✗ ما فيه بناء. شغّل أول: pnpm build:web");
  process.exit(1);
}

createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  // normalize + فحص البداية: ما نخدم أي ملف برا مجلد البناء (مثل /../../.env).
  let file = normalize(join(DIST, path));
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.log(`النسخة التجريبية على http://127.0.0.1:${PORT}`));
