-- المرحلة ٧ (القرار ٧٨، docs/plans/phase-7.md): التقرير الأسبوعي، وبيئة التدريب، وتصدير كل البيانات، ونقل الملكية.

-- علامة نوع القاعدة: live (حقيقية) أو training (تدريب). الخادم يكتبها أول تشغيل، ويرفض يشتغل لو
-- وضعه ما يطابقها (training.ts). كذا خادم التدريب ما يمسح القاعدة الحقيقية بالغلط، والعكس.
CREATE TABLE instance_info (
  key   text PRIMARY KEY,
  value text NOT NULL
);

-- إيميل المالك للتقرير الأسبوعي. يدخله بنفسه من اللوحة، وما يُستخدم إلا بعد ما يأكّده برابط.
-- رمز التأكيد ما ينحفظ، بصمته بس.
ALTER TABLE users ADD COLUMN email text CHECK (email IS NULL OR char_length(email) <= 200);
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
ALTER TABLE users ADD COLUMN email_token_hash text;
ALTER TABLE users ADD COLUMN email_token_expires_at timestamptz;

-- التقرير الأسبوعي: صف واحد لكل أسبوع (week_start بتوقيت الرياض). المفتاح يمنع الإرسال مرتين لو اشتغلت المهمة مرتين.
CREATE TABLE weekly_reports (
  week_start  date PRIMARY KEY,
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  emailed_at  timestamptz
);

-- تصدير كل البيانات (للمالك بس): الملف المشفّر في التخزين الخاص، ورابطه ينتهي بعد ساعة، والملف ينمسح بعدها.
CREATE TABLE data_exports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by  uuid NOT NULL REFERENCES users(id),
  storage_key   text NOT NULL UNIQUE,
  size_bytes    bigint NOT NULL,
  sha256        text NOT NULL,
  created_at    timestamptz NOT NULL,
  expires_at    timestamptz NOT NULL,
  downloaded_at timestamptz,
  purged_at     timestamptz
);
CREATE INDEX data_exports_live ON data_exports (expires_at) WHERE purged_at IS NULL;

-- نقل الملكية داخل المنصة: مهلة ٧٢ ساعة يقدر المالك يلغي فيها، وبعدها المالك الجديد يأكّد برمز من جواله.
CREATE TABLE owner_transfers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user         uuid NOT NULL REFERENCES users(id),
  to_user           uuid NOT NULL REFERENCES users(id),
  -- المالك القديم بعد النقل: يصير مدير عام أو يتوقف (يختار وقت الطلب).
  old_owner_after   text NOT NULL CHECK (old_owner_after IN ('general_manager', 'inactive')),
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'cancelled', 'completed', 'expired')),
  created_at        timestamptz NOT NULL,
  -- من هذا الوقت يقدر المالك الجديد يأكّد. وبعد expires_at بدون تأكيد: ينتهي الطلب.
  confirmable_at    timestamptz NOT NULL,
  expires_at        timestamptz NOT NULL,
  last_reminder_at  timestamptz,
  ready_notified_at timestamptz,
  finished_at       timestamptz,
  CHECK (from_user <> to_user),
  CHECK ((status = 'pending') = (finished_at IS NULL))
);
-- طلب نقل واحد بس ينتظر في أي وقت.
CREATE UNIQUE INDEX owner_transfers_one_pending ON owner_transfers ((true)) WHERE status = 'pending';
