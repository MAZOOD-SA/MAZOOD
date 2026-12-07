-- اشتراطات الطلب (القرار ٧٤، docs/plans/launch-readiness.md البند ٧).
-- requirements: معرّفات اشتراطات من القائمة الثابتة (packages/shared/src/requirements.ts)، فاضية = بدون اشتراطات.
-- الطلب يوصل بس للمزوّد اللي مستنداته المقبولة والسارية تغطي كل اشتراط (الفلترة في الخادم).
-- المستندات الجديدة (استمارة سطحة، تأمين حمولة، رخصة نقل ثقيل) صفوف عادية في provider_documents: doc_type نص بدون قيد.
ALTER TABLE requests
  ADD COLUMN requirements text[] NOT NULL DEFAULT '{}';
