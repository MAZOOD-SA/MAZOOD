-- المرحلة ٦ (القرار ٧٧، docs/plans/phase-6.md): تذاكر الدعم، وملاحظات الفريق على الطلبات،
-- والأسئلة الشائعة ونصوص التنبيهات اللي يعدّلها الفريق من اللوحة.

-- تذكرة الدعم: يفتحها العميل أو المزوّد من «مساعدة». number: رقم قصير يشوفه («رسالتك رقم ١٢»).
CREATE TABLE support_tickets (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number            bigserial UNIQUE,
  user_id           uuid NOT NULL REFERENCES users(id),
  user_role         text NOT NULL CHECK (user_role IN ('factory', 'provider')),
  topic             text NOT NULL CHECK (topic IN ('account', 'verification', 'request', 'suggestion', 'other')),
  request_id        uuid REFERENCES requests(id),
  status            text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'closed')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  -- أول رد من الفريق (مو ملاحظة داخلية): منه تنحسب «مدة أول رد».
  first_response_at timestamptz,
  -- آخر رسالة ظاهرة ومن كتبها: الفريق يشوف «ينتظر ردنا» لما آخر رسالة من العميل.
  last_message_at   timestamptz NOT NULL DEFAULT now(),
  last_message_by   text NOT NULL DEFAULT 'customer' CHECK (last_message_by IN ('customer', 'staff')),
  closed_at         timestamptz,
  closed_by         uuid REFERENCES users(id)
);
CREATE INDEX support_tickets_user ON support_tickets (user_id, created_at DESC);
CREATE INDEX support_tickets_open ON support_tickets (status, created_at) WHERE status <> 'closed';
CREATE INDEX support_tickets_request ON support_tickets (request_id) WHERE request_id IS NOT NULL;

-- رسائل التذكرة. internal: ملاحظة داخلية للفريق، ما يشوفها العميل.
CREATE TABLE ticket_messages (
  id          bigserial PRIMARY KEY,
  ticket_id   uuid NOT NULL REFERENCES support_tickets(id),
  author_id   uuid REFERENCES users(id),
  author_role text NOT NULL CHECK (author_role IN ('customer', 'staff')),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  internal    boolean NOT NULL DEFAULT false CHECK (NOT internal OR author_role = 'staff'),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_messages_ticket ON ticket_messages (ticket_id, created_at, id);

-- ملاحظات الفريق الداخلية على الطلب (شاشة «الطلبات»). ما يشوفها العميل ولا المزوّد.
CREATE TABLE request_admin_notes (
  id          bigserial PRIMARY KEY,
  request_id  uuid NOT NULL REFERENCES requests(id),
  author_id   uuid NOT NULL REFERENCES users(id),
  author_role text NOT NULL,
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_admin_notes_request ON request_admin_notes (request_id, created_at, id);

-- الأسئلة الشائعة لصفحة «مساعدة». فاضي = الافتراضية من الكود (packages/shared/src/faq.ts).
CREATE TABLE faq_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience    text NOT NULL CHECK (audience IN ('factory', 'provider')),
  position    int NOT NULL,
  question_ar text NOT NULL CHECK (char_length(question_ar) BETWEEN 2 AND 200),
  answer_ar   text NOT NULL CHECK (char_length(answer_ar) BETWEEN 2 AND 2000),
  question_en text NOT NULL CHECK (char_length(question_en) BETWEEN 2 AND 200),
  answer_en   text NOT NULL CHECK (char_length(answer_en) BETWEEN 2 AND 2000),
  hidden      boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid REFERENCES users(id)
);
CREATE INDEX faq_items_audience ON faq_items (audience, position);

-- نص بديل لتنبيه (الافتراضي في packages/shared/src/notifications.ts). حذف الصف = رجوع للافتراضي.
CREATE TABLE message_templates (
  event      text PRIMARY KEY,
  text_ar    text NOT NULL CHECK (char_length(text_ar) BETWEEN 1 AND 300),
  text_en    text NOT NULL CHECK (char_length(text_en) BETWEEN 1 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id)
);
