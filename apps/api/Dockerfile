# صورة الخادم للنسخة الحقيقية (docs/deploy.md). تشتغل على أي استضافة تقبل Docker، والاستضافة نفسها ما انحسمت (القرار ١٧).
# البناء من جذر المستودع:  docker build -f apps/api/Dockerfile -t mazood-api .
# التشغيل يحتاج متغيرات الإنتاج (apps/api/.env.production.example)، والخادم يرفض يشتغل لو نقص شي مهم (config.ts).
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    PORT=3001 \
    HOST=0.0.0.0
WORKDIR /app
RUN corepack enable

# الحزم أول (تتخزّن مع البناء لين يتغيّر package.json أو القفل). كل ملفات package.json في المستودع لازم تنسخ عشان القفل يطابق.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/app/package.json apps/app/
COPY packages/shared/package.json packages/shared/
COPY packages/brand/package.json packages/brand/
RUN pnpm install --frozen-lockfile --prod --filter "@mazood/api..." && pnpm store prune

# الكود: الخادم والحزمة المشتركة بس (بدون التطبيق والوثائق والاختبارات).
COPY packages/shared/src packages/shared/src
COPY apps/api/src apps/api/src
COPY apps/api/migrations apps/api/migrations
RUN find apps/api/src packages/shared/src -name "*.test.ts" -delete

# مستخدم عادي، مو root. مجلد المستندات (STORAGE_DIR) يتركّب من برا كـ volume ومالكه هذا المستخدم.
RUN mkdir -p /data/files && chown -R node:node /data
USER node

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/health/ready').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "apps/api/src/server.ts"]
