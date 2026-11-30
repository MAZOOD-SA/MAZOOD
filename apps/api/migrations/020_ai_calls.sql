-- الوكلاء (القرار ٦٤، docs/plans/ai-native.md الخطوة ١): سجل لكل استدعاء لخدمة الذكاء الاصطناعي.
-- منه نحسب التكلفة الشهرية ونقارنها بالحد، ومنه تعرف الإدارة مين استخدم وش.
-- ما نحفظ النص اللي انرسل ولا الرد (خصوصية): بس الأرقام والحالة.
CREATE TABLE ai_calls (
  id              bigserial PRIMARY KEY,
  at              timestamptz NOT NULL DEFAULT now(),
  -- اسم الوكيل، مثل request_classifier
  agent           text NOT NULL CHECK (agent ~ '^[a-z_]{2,60}$'),
  -- المستخدم اللي يشتغل الوكيل نيابةً عنه (null لوكلاء المنصة مثل المطابقة)
  on_behalf_of    uuid REFERENCES users(id),
  model           text NOT NULL,
  -- ok: نجح. invalid_output: رد بشكل غلط. refused: الخدمة رفضت. error: خطأ اتصال أو خدمة.
  status          text NOT NULL CHECK (status IN ('ok','invalid_output','refused','error')),
  input_tokens    integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens   integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cache_read_tokens  integer NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  cache_write_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  -- التكلفة بالجزء من مليون دولار (micro-USD)، لأن الاستدعاء الواحد أقل من هللة
  cost_micro_usd  bigint NOT NULL DEFAULT 0 CHECK (cost_micro_usd >= 0),
  -- كم معلومة شخصية (جوال، هوية، آيبان، إيميل) انشالت من النص قبل الإرسال
  redactions      integer NOT NULL DEFAULT 0 CHECK (redactions >= 0),
  duration_ms     integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0)
);
CREATE INDEX ai_calls_at_idx ON ai_calls (at);

-- السجل إضافة فقط، مثل audit_log.
CREATE TRIGGER ai_calls_no_update_delete
  BEFORE UPDATE OR DELETE ON ai_calls
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

-- تنبيه الحد الشهري: صف واحد لكل شهر ومستوى (٨٠٪ و١٠٠٪)، عشان التنبيه ما يتكرر.
CREATE TABLE ai_budget_alerts (
  month   text NOT NULL CHECK (month ~ '^[0-9]{4}-[0-9]{2}$'),
  level   integer NOT NULL CHECK (level IN (80, 100)),
  at      timestamptz NOT NULL DEFAULT now(),
  spent_halalas integer NOT NULL,
  cap_halalas   integer NOT NULL,
  PRIMARY KEY (month, level)
);
