// التقرير الأسبوعي للمالك (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم ج).
//
// - كل أسبوع في اليوم والساعة اللي بالإعداد weeklyReport (المقترح: الأحد ٨ الصبح بتوقيت الرياض):
//   ملخص الأسبوع اللي فات (٧ أيام لين منتصف ليل يوم التقرير) مقابل الأسبوع اللي قبله.
// - **أرقام بس، بدون أي بيانات شخصية**: الإيميل يطلع برا المنصة.
// - يوصل للمالك تنبيه داخل التطبيق دائمًا، وإيميل لو عنده إيميل مؤكّد ومزوّد الإيميل مضبوط.
// - آمن لو اشتغلت المهمة مرتين: جدول weekly_reports مفتاحه بداية الأسبوع، فالتقرير ينكتب مرة وحدة.
// - إيميل المالك: يدخله بنفسه ويأكّده برابط (رمز عشوائي، نحفظ بصمته بس، وينتهي بعد ٢٤ ساعة).
import { createHash, randomBytes } from "node:crypto";
import { changePct, healthFlags } from "@mazood/shared";
import { audit } from "./audit.ts";
import type { SessionUser } from "./auth.ts";
import type { Db } from "./db.ts";
import type { EmailSender } from "./email.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";
import { notify } from "./notify.ts";
import { pendingApprovals } from "./owner.ts";
import { serviceStats } from "./routes/platform-admin.ts";
import { getSettings } from "./settings.ts";

const RIYADH_MS = 3 * 3600_000;
const DAY_MS = 86400_000;
export const EMAIL_TOKEN_TTL_MS = 24 * 3600_000;

/** منتصف ليل اليوم بتوقيت الرياض (كـ Date بتوقيت UTC). */
export function riyadhMidnight(now: Date): Date {
  const local = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - RIYADH_MS);
}

/** أرقام فترة: المكتمل وقيمته والطلبات الجديدة (نفس تعريفات «الأرقام»)، والعملاء والمزوّدين الجدد. */
async function weekNumbers(db: Db, from: Date, to: Date) {
  const [r] = await db.query<{ completed: number; value: string; requests: number; customers: number; providers: number }>(
    `SELECT (SELECT count(*)::int FROM orders o WHERE o.confirmed_at >= $1 AND o.confirmed_at < $2) AS completed,
            (SELECT COALESCE(sum(o.price_halalas), 0)::text FROM orders o WHERE o.confirmed_at >= $1 AND o.confirmed_at < $2) AS value,
            (SELECT count(*)::int FROM requests r WHERE r.created_at >= $1 AND r.created_at < $2) AS requests,
            (SELECT count(*)::int FROM users u WHERE u.role = 'factory' AND u.created_at >= $1 AND u.created_at < $2) AS customers,
            (SELECT count(*)::int FROM users u WHERE u.role = 'provider' AND u.created_at >= $1 AND u.created_at < $2) AS providers`,
    [from, to],
  );
  return { completed: r.completed, completedValueHalalas: Number(r.value), requests: r.requests, newCustomers: r.customers, newProviders: r.providers };
}
export type WeekNumbers = Awaited<ReturnType<typeof weekNumbers>>;

/** يبني التقرير للأسبوع اللي ينتهي عند end (منتصف ليل يوم التقرير، أو «الحين» للإرسال اليدوي). */
export async function buildWeeklyReport(db: Db, end: Date) {
  const start = new Date(end.getTime() - 7 * DAY_MS);
  const prevStart = new Date(start.getTime() - 7 * DAY_MS);
  const current = await weekNumbers(db, start, end);
  const previous = await weekNumbers(db, prevStart, start);
  // صحة المنصة: الشهر الحالي من serviceStats (نفس لوحة المالك و«الأرقام»).
  const settings = await getSettings(db);
  const month = (await serviceStats(db, end)).months.at(-1)!;
  const health = { avgOffersPerRequest: month.avgOffersPerRequest, avgMinutesToFirstOffer: month.avgMinutesToFirstOffer, cancelRatePct: month.cancelRatePct };
  const keys = Object.keys(current) as (keyof WeekNumbers)[];
  return {
    from: start.toISOString(),
    to: end.toISOString(),
    current,
    previous,
    changePct: Object.fromEntries(keys.map((k) => [k, changePct(current[k], previous[k])])) as Record<keyof WeekNumbers, number | null>,
    health: { ...health, completionRatePct: month.completionRatePct, flags: healthFlags(health, settings.healthAlerts) },
    pendingApprovals: (await pendingApprovals(db)).length,
  };
}
export type WeeklyReport = Awaited<ReturnType<typeof buildWeeklyReport>>;

const sar = (halalas: number) => `${(halalas / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} ريال`;
const arrow = (c: number | null) => (c == null ? "" : c > 0 ? ` (▲ ${c}٪)` : c < 0 ? ` (▼ ${-c}٪)` : " (بدون تغيير)");

/** سطر قصير للتنبيه داخل التطبيق. */
export function reportSummary(r: WeeklyReport): string {
  return `${r.current.completed} طلب مكتمل${arrow(r.changePct.completed)} بقيمة ${sar(r.current.completedValueHalalas)}`;
}

/** نص الإيميل: أرقام بس، بدون أسماء أو جوالات. */
export function reportEmailText(r: WeeklyReport, dashboardUrl: string | null): string {
  const c = r.current;
  const lines = [
    `ملخص أسبوع مزوّد (${r.from.slice(0, 10)} إلى ${new Date(Date.parse(r.to) - 1).toISOString().slice(0, 10)})`,
    "",
    `الطلبات المكتملة: ${c.completed}${arrow(r.changePct.completed)}`,
    `قيمتها: ${sar(c.completedValueHalalas)}${arrow(r.changePct.completedValueHalalas)}`,
    `الطلبات الجديدة: ${c.requests}${arrow(r.changePct.requests)}`,
    `عملاء جدد: ${c.newCustomers} · مزوّدين جدد: ${c.newProviders}`,
    "",
    "صحة المنصة (هذا الشهر):",
    `متوسط العروض على الطلب: ${r.health.avgOffersPerRequest ?? "ما فيه بيانات"}${r.health.flags.avgOffersPerRequest ? " (برا الحد)" : ""}`,
    `الوقت لأول عرض: ${r.health.avgMinutesToFirstOffer == null ? "ما فيه بيانات" : `${r.health.avgMinutesToFirstOffer} دقيقة`}${r.health.flags.avgMinutesToFirstOffer ? " (برا الحد)" : ""}`,
    `نسبة الإلغاء: ${r.health.cancelRatePct == null ? "ما فيه بيانات" : `${r.health.cancelRatePct}٪`}${r.health.flags.cancelRatePct ? " (برا الحد)" : ""}`,
  ];
  if (r.pendingApprovals > 0) lines.push("", `ينتظر قرارك: ${r.pendingApprovals}`);
  if (dashboardUrl) lines.push("", `افتح لوحة المالك: ${dashboardUrl}`);
  return lines.join("\n");
}

async function owners(db: Db) {
  return db.query<{ user_id: string; email: string | null; email_verified_at: Date | null }>(
    "SELECT s.user_id, u.email, u.email_verified_at FROM staff s JOIN users u ON u.id = s.user_id WHERE s.active AND s.role = 'owner'",
  );
}

/** يوصّل التقرير للمالك: تنبيه داخل التطبيق دائمًا، وإيميل لو مؤكّد والإرسال مضبوط. يرجّع هل انرسل إيميل. */
async function deliver(db: Db, email: EmailSender, report: WeeklyReport, now: Date, dedupeKey?: string): Promise<boolean> {
  const list = await owners(db);
  await notify(
    db,
    list.map((o) => o.user_id),
    "weekly_report",
    { title: reportSummary(report), link: { screen: "owner" } },
    now,
    dedupeKey,
  );
  let emailed = false;
  for (const o of list) {
    if (!email.enabled || !o.email || !o.email_verified_at) continue;
    try {
      await email.send(o.email, "ملخص أسبوع مزوّد", reportEmailText(report, null));
      emailed = true;
    } catch {
      // فشل الإيميل ما يوقف التقرير: التنبيه داخل التطبيق وصل.
    }
  }
  return emailed;
}

/**
 * المهمة الدورية: لو اليوم يوم التقرير وعدّت ساعته، ينكتب تقرير الأسبوع ويوصل. مرة وحدة لكل أسبوع.
 * لو الخادم كان طافي وقت التقرير، يطلع أول ما يشتغل في نفس اليوم.
 */
export async function weeklyReportDue(db: Db, email: EmailSender, now: Date): Promise<number> {
  const { weeklyReport: w } = await getSettings(db);
  if (!w.enabled) return 0;
  const local = new Date(now.getTime() + RIYADH_MS);
  if (local.getUTCDay() !== w.weekday || local.getUTCHours() < w.hour) return 0;
  const end = riyadhMidnight(now);
  const weekStart = new Date(end.getTime() - 7 * DAY_MS + RIYADH_MS).toISOString().slice(0, 10);
  const report = await buildWeeklyReport(db, end);
  const inserted = await db.query(
    "INSERT INTO weekly_reports (week_start, data, created_at) VALUES ($1,$2,$3) ON CONFLICT (week_start) DO NOTHING RETURNING week_start",
    [weekStart, JSON.stringify(report), now],
  );
  if (!inserted.length) return 0;
  if (await deliver(db, email, report, now, `weekly_report:${weekStart}`))
    await db.query("UPDATE weekly_reports SET emailed_at=$2 WHERE week_start=$1", [weekStart, now]);
  return 1;
}

/** «أرسل التقرير الحين» من اللوحة: آخر ٧ أيام لين الحين. ما يحجز تقرير الأسبوع الدوري. */
export async function sendWeeklyReportNow(db: Db, email: EmailSender, owner: SessionUser, now: Date) {
  const report = await buildWeeklyReport(db, now);
  const emailed = await deliver(db, email, report, now);
  await audit(db, actorOf(owner), "weekly_report.sent_manually", undefined, { emailed });
  return { report, emailed };
}

export async function lastWeeklyReport(db: Db) {
  const [r] = await db.query<{ week_start: string; data: WeeklyReport; created_at: Date; emailed_at: Date | null }>(
    "SELECT week_start::text, data, created_at, emailed_at FROM weekly_reports ORDER BY week_start DESC LIMIT 1",
  );
  return r ? { weekStart: r.week_start, report: r.data, createdAt: new Date(r.created_at).toISOString(), emailed: !!r.emailed_at } : null;
}

// ───────── إيميل المالك ─────────

const tokenHash = (token: string) => createHash("sha256").update(`email:${token}`).digest("hex");

/** المالك يدخل إيميله. ينحفظ «غير مؤكّد»، ويوصله رابط تأكيد لو الإرسال مضبوط. */
export async function setOwnerEmail(db: Db, email: EmailSender, owner: SessionUser, address: string, publicApiUrl: string, now: Date) {
  const token = randomBytes(32).toString("base64url");
  await db.query("UPDATE users SET email=$2, email_verified_at=NULL, email_token_hash=$3, email_token_expires_at=$4 WHERE id=$1", [
    owner.id,
    address,
    tokenHash(token),
    new Date(now.getTime() + EMAIL_TOKEN_TTL_MS),
  ]);
  // ما نكتب الإيميل نفسه في السجل (بيانات شخصية): بس إنه تغيّر.
  await audit(db, actorOf(owner), "owner.email_set", { type: "user", id: owner.id });
  let sent = false;
  if (email.enabled) {
    try {
      await email.send(
        address,
        "أكّد إيميلك في مزوّد",
        `عشان يوصلك التقرير الأسبوعي على هذا الإيميل، افتح الرابط خلال ٢٤ ساعة:\n${publicApiUrl}/v1/email/verify?token=${token}\n\nلو ما طلبته أنت، تجاهل هذي الرسالة.`,
      );
      sent = true;
    } catch {
      sent = false;
    }
  }
  return { sent };
}

/** فتح رابط التأكيد. الرمز يُستخدم مرة وحدة. */
export async function verifyOwnerEmail(db: Db, token: string, now: Date): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false;
  const rows = await db.query<{ id: string }>(
    `UPDATE users SET email_verified_at=$2, email_token_hash=NULL, email_token_expires_at=NULL
      WHERE email_token_hash=$1 AND email_token_expires_at > $2 AND email IS NOT NULL RETURNING id`,
    [tokenHash(token), now],
  );
  if (!rows.length) return false;
  await audit(db, { id: rows[0].id, role: "staff" }, "owner.email_verified", { type: "user", id: rows[0].id });
  return true;
}

export async function ownerEmailStatus(db: Db, userId: string) {
  const [u] = await db.query<{ email: string | null; email_verified_at: Date | null }>("SELECT email, email_verified_at FROM users WHERE id=$1", [userId]);
  if (!u) throw new ApiError(404, "not_found");
  return { email: u.email, verified: !!u.email_verified_at };
}
