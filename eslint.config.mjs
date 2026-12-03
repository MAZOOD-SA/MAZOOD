// المدقق (ESLint): يلقط أخطاء الكود قبل ما توصل للمستخدم. يشتغل بالأمر: pnpm lint
// التنسيق (المسافات والأسطر) شغل prettier، فالمدقق هنا للأخطاء بس، مو للشكل.
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/node_modules/**", "**/dist/**", "**/.expo/**", "graphify-out/**", "playwright-report/**", "test-results/**", ".claude/**", "brand/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      // متغير غير مستخدم = غالبًا خطأ أو بقايا. اللي يبدأ بـ _ مقصود.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // == بدل === يخلط "0" مع 0 (خطير مع المبالغ).
      eqeqeq: ["error", "always", { null: "ignore" }],
      // الخادم يكتب سجلاته في الطرفية، فـ console مسموح.
      "no-console": "off",
    },
  },
  // الواجهة: قواعد React Hooks (ترتيب الـ hooks، والاعتماديات الناقصة اللي تسبب بيانات قديمة على الشاشة).
  {
    files: ["apps/app/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  // ملفات CommonJS (إعدادات Metro وBabel).
  {
    files: ["**/*.cjs", "**/metro.config.js", "**/babel.config.js"],
    languageOptions: { sourceType: "commonjs", globals: globals.node },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
