-- سجل الأخطاء (القرار ٧٣): أخطاء الخادم والمهام الدورية والشاشات، عشان المدير العام والمالك يشوفونها
-- من لوحة الإدارة بدون خدمة خارجية. النصوص تنحفظ بعد تنظيفها من الجوالات والرموز وأرقام الهويات
-- (apps/api/src/error-log.ts). تنحذف تلقائيًا بعد ٩٠ يوم (jobs.ts).
CREATE TABLE error_events (
  id          bigserial PRIMARY KEY,
  -- بصمة الخطأ: نفس النوع ونفس الرسالة ونفس مكان الكود = نفس البصمة، فتتجمّع في اللوحة.
  fingerprint text NOT NULL,
  source      text NOT NULL CHECK (source IN ('server', 'job', 'client')),
  name        text NOT NULL,
  message     text NOT NULL,
  stack       text,
  -- مسار الطلب بصيغته العامة (/v1/requests/:id)، أو مسار الشاشة. بدون أي قيم من الرابط.
  route       text,
  -- الرقم المرجعي اللي ظهر للمستخدم مع رسالة الخطأ.
  request_id  text,
  user_id     uuid,
  user_role   text,
  platform    text,
  app_version text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX error_events_recent ON error_events (created_at DESC);
CREATE INDEX error_events_fingerprint ON error_events (fingerprint, created_at DESC);
CREATE INDEX error_events_request ON error_events (request_id);
