// تعديل المحتوى بدون مبرمج (المرحلة ٦، القرار ٧٧، docs/plans/phase-6.md القسم د):
//  - الأسئلة الشائعة لصفحة «مساعدة»: جدول faq_items. لين يعدّل أحد، الجدول فاضي وتطلع الافتراضية من
//    packages/shared/src/faq.ts. أول ما تنفتح شاشة المحتوى تنحفظ الافتراضية في الجدول، ومن بعدها الجدول هو المرجع.
//  - نصوص التنبيهات: الافتراضي في packages/shared/src/notifications.ts، والبديل في message_templates.
// كل تعديل ينكتب في سجل الإجراءات مع القيمة قبل وبعد.
import {
  DEFAULT_FAQ,
  FAQ_AUDIENCES,
  NOTIFICATION_EVENT_IDS,
  NOTIFICATION_TEXT,
  templateProblems,
  type FaqAudience,
  type FaqEntry,
  type FaqItemBody,
  type MessageTemplateBody,
  type NotificationEvent,
  type TemplateOverrides,
} from "@mazood/shared";
import type { SessionUser } from "./auth.ts";
import { audit } from "./audit.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";

type FaqRow = {
  id: string;
  audience: FaqAudience;
  position: number;
  question_ar: string;
  answer_ar: string;
  question_en: string;
  answer_en: string;
  hidden: boolean;
};

const toEntry = (r: FaqRow): FaqEntry => ({
  id: r.id,
  audience: r.audience,
  position: r.position,
  hidden: r.hidden,
  q: { ar: r.question_ar, en: r.question_en },
  a: { ar: r.answer_ar, en: r.answer_en },
});

/** ما فيه أي سؤال محفوظ = الفريق ما عدّل للحين. */
async function faqStored(db: Db): Promise<boolean> {
  return (await db.query("SELECT 1 FROM faq_items LIMIT 1")).length > 0;
}

/** صفحة «مساعدة»: الظاهرة بس، بالترتيب. بدون تعديل: الافتراضية. */
export async function publicFaq(db: Db): Promise<Record<FaqAudience, { q: { ar: string; en: string }; a: { ar: string; en: string } }[]>> {
  if (!(await faqStored(db))) return { factory: [...DEFAULT_FAQ.factory], provider: [...DEFAULT_FAQ.provider] };
  const rows = await db.query<FaqRow>("SELECT * FROM faq_items WHERE NOT hidden ORDER BY audience, position, id");
  const out = { factory: [], provider: [] } as Record<FaqAudience, { q: { ar: string; en: string }; a: { ar: string; en: string } }[]>;
  for (const r of rows) out[r.audience].push({ q: { ar: r.question_ar, en: r.question_en }, a: { ar: r.answer_ar, en: r.answer_en } });
  return out;
}

/** شاشة المحتوى: كل الأسئلة (منها المخفية). أول مرة: تنحفظ الافتراضية في الجدول عشان تنعدّل. */
export async function adminFaq(db: Db): Promise<FaqEntry[]> {
  await db.tx(async (t) => {
    // قفل على مستوى العملية: لو انفتحت الشاشة مرتين بنفس اللحظة، ما تنحفظ الافتراضية مرتين.
    await t.query("SELECT pg_advisory_xact_lock(hashtext('faq_items_seed'))");
    if (await faqStored(t)) return;
    for (const audience of FAQ_AUDIENCES) {
      let position = 0;
      for (const item of DEFAULT_FAQ[audience]) {
        await t.query("INSERT INTO faq_items (audience, position, question_ar, answer_ar, question_en, answer_en) VALUES ($1,$2,$3,$4,$5,$6)", [
          audience,
          position++,
          item.q.ar,
          item.a.ar,
          item.q.en,
          item.a.en,
        ]);
      }
    }
  });
  return (await db.query<FaqRow>("SELECT * FROM faq_items ORDER BY audience, position, id")).map(toEntry);
}

export async function createFaq(db: Db, staff: SessionUser, body: FaqItemBody): Promise<FaqEntry> {
  await adminFaq(db);
  const [row] = await db.query<FaqRow>(
    `INSERT INTO faq_items (audience, position, question_ar, answer_ar, question_en, answer_en, hidden, updated_by)
     VALUES ($1, (SELECT COALESCE(max(position) + 1, 0) FROM faq_items WHERE audience = $1), $2,$3,$4,$5,$6,$7) RETURNING *`,
    [body.audience, body.questionAr, body.answerAr, body.questionEn, body.answerEn, body.hidden, staff.id],
  );
  await audit(db, actorOf(staff), "content.faq_created", { type: "faq", id: row.id }, { audience: body.audience, question: body.questionAr });
  return toEntry(row);
}

export async function updateFaq(db: Db, staff: SessionUser, id: string, body: FaqItemBody): Promise<FaqEntry> {
  return db.tx(async (t) => {
    const [before] = await t.query<FaqRow>("SELECT * FROM faq_items WHERE id=$1 FOR UPDATE", [id]);
    if (!before) throw new ApiError(404, "not_found");
    // نقل سؤال لجمهور ثاني: يروح آخر القائمة هناك.
    const position =
      before.audience === body.audience
        ? before.position
        : (await t.query<{ p: number }>("SELECT COALESCE(max(position) + 1, 0)::int AS p FROM faq_items WHERE audience = $1", [body.audience]))[0].p;
    const [row] = await t.query<FaqRow>(
      `UPDATE faq_items SET audience=$2, position=$3, question_ar=$4, answer_ar=$5, question_en=$6, answer_en=$7, hidden=$8,
              updated_at=now(), updated_by=$9 WHERE id=$1 RETURNING *`,
      [id, body.audience, position, body.questionAr, body.answerAr, body.questionEn, body.answerEn, body.hidden, staff.id],
    );
    await audit(t, actorOf(staff), "content.faq_updated", { type: "faq", id }, { from: toEntry(before), to: toEntry(row) });
    return toEntry(row);
  });
}

export async function deleteFaq(db: Db, staff: SessionUser, id: string): Promise<void> {
  const [row] = await db.query<FaqRow>("DELETE FROM faq_items WHERE id=$1 RETURNING *", [id]);
  if (!row) throw new ApiError(404, "not_found");
  await audit(db, actorOf(staff), "content.faq_deleted", { type: "faq", id }, { deleted: toEntry(row) });
}

/** ترتيب جديد لأسئلة جمهور واحد: لازم تكون كل أسئلته بالضبط، عشان ما يضيع سؤال من الترتيب. */
export async function reorderFaq(db: Db, staff: SessionUser, audience: FaqAudience, ids: string[]): Promise<void> {
  await db.tx(async (t) => {
    const current = (await t.query<{ id: string }>("SELECT id FROM faq_items WHERE audience=$1 FOR UPDATE", [audience])).map((r) => r.id);
    if (current.length !== ids.length || !current.every((id) => ids.includes(id))) throw new ApiError(409, "faq_order_mismatch");
    for (const [position, id] of ids.entries()) await t.query("UPDATE faq_items SET position=$2 WHERE id=$1", [id, position]);
    await audit(t, actorOf(staff), "content.faq_reordered", { type: "faq", id: audience }, { ids });
  });
}

// ───────── نصوص التنبيهات ─────────

/** النصوص البديلة المحفوظة. التنبيه يستخدمها لو موجودة (notify.ts وroutes/notifications.ts). */
export async function templateOverrides(db: Db): Promise<TemplateOverrides> {
  const rows = await db.query<{ event: string; text_ar: string; text_en: string }>("SELECT event, text_ar, text_en FROM message_templates");
  const out: TemplateOverrides = {};
  for (const r of rows) {
    // حدث انشال من الكود بعدين: نتجاهل نصه بدل ما يوقف التنبيهات.
    if ((NOTIFICATION_EVENT_IDS as string[]).includes(r.event)) out[r.event as NotificationEvent] = { ar: r.text_ar, en: r.text_en };
  }
  return out;
}

export async function adminTemplates(db: Db) {
  const overrides = await templateOverrides(db);
  return NOTIFICATION_EVENT_IDS.map((event) => ({ event, default: NOTIFICATION_TEXT[event], override: overrides[event] ?? null }));
}

export async function setTemplate(db: Db, staff: SessionUser, event: NotificationEvent, body: MessageTemplateBody): Promise<void> {
  const problems = [...templateProblems(event, "ar", body.ar).map((p) => `ar:${p}`), ...templateProblems(event, "en", body.en).map((p) => `en:${p}`)];
  if (problems.length) throw new ApiError(400, "template_placeholders", undefined, { problems });
  await db.tx(async (t) => {
    const before = (await templateOverrides(t))[event] ?? null;
    await t.query(
      `INSERT INTO message_templates (event, text_ar, text_en, updated_at, updated_by) VALUES ($1,$2,$3,now(),$4)
       ON CONFLICT (event) DO UPDATE SET text_ar=EXCLUDED.text_ar, text_en=EXCLUDED.text_en, updated_at=now(), updated_by=EXCLUDED.updated_by`,
      [event, body.ar, body.en, staff.id],
    );
    await audit(t, actorOf(staff), "content.template_updated", { type: "message_template", id: event }, { from: before ?? NOTIFICATION_TEXT[event], to: body });
  });
}

export async function resetTemplate(db: Db, staff: SessionUser, event: NotificationEvent): Promise<void> {
  const [row] = await db.query<{ text_ar: string; text_en: string }>("DELETE FROM message_templates WHERE event=$1 RETURNING text_ar, text_en", [event]);
  if (!row) return;
  await audit(db, actorOf(staff), "content.template_reset", { type: "message_template", id: event }, { from: { ar: row.text_ar, en: row.text_en } });
}
