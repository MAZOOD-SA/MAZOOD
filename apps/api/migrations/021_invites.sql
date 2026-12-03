-- روابط الدعوة (docs/plans/launch-readiness.md، البند ج١، القرار ٦٦).
-- نوعين:
--   customer: من الإدارة للملاك (الشريك يرسله بنفسه). عليه «مصدر» مثل «الشريك، الموجة ١» عشان نقيس كل موجة.
--   provider: من المصنع لمزوّده («جب مزوّدك معك»)، أو من الإدارة للمزوّدين الأساسيين. المزوّد يمر على نفس التوثيق كامل.
-- ما فيه أي بيانات شخصية في الرابط: رمز عشوائي بس، والمصدر وصف عام يكتبه الموظف.
CREATE TABLE invite_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- الرمز اللي في الرابط: عشوائي، أحرف وأرقام بس.
  code         text NOT NULL UNIQUE CHECK (code ~ '^[A-Za-z0-9]{8,32}$'),
  kind         text NOT NULL CHECK (kind IN ('customer', 'provider')),
  -- وصف المصدر (للقياس). ما ينكتب فيه اسم شخص أو رقم.
  source       text NOT NULL CHECK (char_length(source) BETWEEN 2 AND 60),
  created_by   uuid REFERENCES users(id),
  -- رابط المزوّد: المصنع اللي دعاه. رابط العميل: فاضي.
  factory_id   uuid REFERENCES factories(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  revoked_at   timestamptz,
  -- كم مرة انفتح (بدون أي معلومة عن اللي فتحه).
  opens        integer NOT NULL DEFAULT 0 CHECK (opens >= 0),
  -- رابط العميل ما يكون من مصنع. رابط المزوّد يكون من مصنع، أو من الإدارة (المزوّدين الأساسيين).
  CHECK (kind = 'provider' OR factory_id IS NULL)
);
-- رابط مزوّد واحد فعّال لكل مصنع.
CREATE UNIQUE INDEX invite_links_factory_provider_idx ON invite_links (factory_id) WHERE kind = 'provider' AND revoked_at IS NULL;

-- الحساب الجديد اللي سجّل من رابط. ينحفظ مرة وحدة وقت إنشاء الحساب، وما يتغيّر.
ALTER TABLE users ADD COLUMN invite_link_id uuid REFERENCES invite_links(id);
CREATE INDEX users_invite_link_idx ON users (invite_link_id) WHERE invite_link_id IS NOT NULL;
