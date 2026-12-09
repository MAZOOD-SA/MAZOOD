-- المرحلة ٧ (القرار ٧٨، docs/plans/phase-7.md): «بانتظار قرارك» في لوحة المالك.
-- أي شي يحتاج موافقة المالك ينكتب هنا: المدير العام يقترح عمولة جديدة، والاسترجاع فوق الحد (مع الفوترة).
-- payload: تفاصيل الطلب حسب النوع (commission_change: { fromBps, toBps }).
CREATE TABLE owner_approvals (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind           text NOT NULL CHECK (kind IN ('commission_change', 'refund')),
  payload        jsonb NOT NULL,
  reason         text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  requested_by   uuid NOT NULL REFERENCES users(id),
  requested_role text NOT NULL,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at     timestamptz NOT NULL DEFAULT now(),
  decided_by     uuid REFERENCES users(id),
  decided_at     timestamptz,
  decision_note  text CHECK (decision_note IS NULL OR char_length(decision_note) <= 500),
  CHECK ((status = 'pending') = (decided_at IS NULL))
);
CREATE INDEX owner_approvals_pending ON owner_approvals (created_at) WHERE status = 'pending';
-- اقتراح عمولة واحد بس ينتظر في أي وقت: الاقتراح الجديد يحل محل القديم (القديم يصير withdrawn).
CREATE UNIQUE INDEX owner_approvals_one_commission ON owner_approvals (kind) WHERE status = 'pending' AND kind = 'commission_change';
