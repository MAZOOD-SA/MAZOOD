-- «اطلب من نفس المزوّد» (القرار ٦٧، docs/plans/launch-readiness.md البند ج٢).
-- العميل يختار مزوّد تعامل معه قبل (طلب منفّذ، أو سجّل من رابط «ادعُ مزوّدك»)، والطلب يروح له أول
-- لمدة قصيرة (إعداد directRequestMinutes). بعدها ينفتح للمزوّدين المؤهّلين كلهم مثل أي طلب.
-- direct_opened_at: متى انفتح للكل وانبلّغ الباقين (المهمة الدورية تثبّته مرة وحدة).
ALTER TABLE requests
  ADD COLUMN direct_provider_id uuid REFERENCES providers(id),
  ADD COLUMN direct_until       timestamptz,
  ADD COLUMN direct_opened_at   timestamptz,
  ADD CONSTRAINT requests_direct_pair CHECK ((direct_provider_id IS NULL) = (direct_until IS NULL));

CREATE INDEX requests_direct_due_idx ON requests (direct_until) WHERE direct_until IS NOT NULL AND direct_opened_at IS NULL;
