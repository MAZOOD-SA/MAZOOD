// المهام الدورية: تشتغل كل دقيقة داخل الخادم (server.ts). اليوم: التأكيد التلقائي، وحفظ حالة الطلبات المنتهية،
// وطلبات الإلغاء اللي ما رد عليها المزوّد في المهلة (تتحوّل بلاغ).
// كل مهمة لازم تكون آمنة لو اشتغلت مرتين أو تأخرت: الحالة الفعلية تنحسب وقت القراءة أصلًا
// (effectiveStatus في orders.ts)، والمهمة بس تثبّتها في القاعدة.
// والتنبيهات: التذكيرات (تأكيد الاستلام، وقرب انتهاء المستند أو الاشتراك)، وإرسال اللي ينتظر (notify.ts).
import type { Db } from "./db.ts";
import { cleanError, describeThrown, purgeOldErrors, recordError } from "./error-log.ts";
import { remindersDue } from "./reminders.ts";
import { events } from "./events.ts";
import { deliverPending, type PushSender } from "./notify.ts";
import type { SmsSender } from "./sms.ts";
import { cancellationTimeoutsDue } from "./cancellations.ts";
import { autoConfirmDue } from "./execution.ts";
import { openDirectRequestsDue } from "./direct.ts";
import { alertLateRequests } from "./late-requests.ts";
import { alertOverdueTickets } from "./support.ts";
import type { Config } from "./config.ts";
import { purgeExpiredExports } from "./data-export.ts";
import { noEmail, type EmailSender } from "./email.ts";
import { ownerTransfersDue } from "./owner-transfer.ts";
import type { FileStorage } from "./storage.ts";
import { nightlyTrainingResetDue } from "./training.ts";
import { weeklyReportDue } from "./weekly-report.ts";

export const JOBS_INTERVAL_MS = 60_000;

export type JobDeps = {
  sms: SmsSender;
  push: PushSender | null;
  /** المرحلة ٧: الإيميل (التقرير الأسبوعي)، والتخزين (مسح ملفات التصدير المنتهية)، والإعدادات (بيئة التدريب). */
  email?: EmailSender;
  storage?: FileStorage;
  config?: Config;
};

export async function runScheduledJobs(db: Db, now: Date, deps?: JobDeps) {
  // بيئة التدريب: ترجع لحالتها الأولى كل ليلة (training.ts). بعدها ما فيه شي ثاني يحتاج يشتغل هذي الدورة.
  if (deps?.config && deps.storage && (await nightlyTrainingResetDue(db, deps.storage, deps.config, now))) return { trainingReset: true };
  // الطلب المفتوح اللي عدّت مدته: «انتهى بدون عروض». العروض اللي عليه تبقى، لأن المصنع يقدر يعيد نشره.
  const expired = await db.query<{ id: string }>(
    "UPDATE requests SET status='expired', updated_at=$1 WHERE status='awaiting_offers' AND expires_at <= $1 RETURNING id",
    [now],
  );
  // «اطلب من نفس المزوّد»: خلصت مدة المزوّد المختار، فينفتح الطلب للكل وينبلّغون.
  const directOpened = await openDirectRequestsDue(db, now);
  for (const requestId of directOpened) await events.directOpened(db, requestId, now);
  // تأخر أول عرض (القرار ٦٩): تنبيه الفريق مرة وحدة لكل طلب.
  const lateAlerted = await alertLateRequests(db, now);
  // تذاكر الدعم اللي عدّت هدف أول رد (القرار ٧٧): تنبيه المدير العام مرة وحدة لكل تذكرة.
  const ticketsOverdue = await alertOverdueTickets(db, now);
  const autoConfirmed = await autoConfirmDue(db, now);
  for (const requestId of autoConfirmed) await events.toCustomer(db, requestId, "rate_provider", now);
  const cancellationTimeouts = await cancellationTimeoutsDue(db, now);
  const reminders = await remindersDue(db, now);
  // سجل الأخطاء: نشيل اللي عدّى عليه ٩٠ يوم (error-log.ts).
  const errorsPurged = await purgeOldErrors(db, now);
  // المرحلة ٧: التقرير الأسبوعي للمالك، ونقل الملكية (التذكير والمهلة)، ومسح ملفات التصدير المنتهية.
  const weeklyReport = await weeklyReportDue(db, deps?.email ?? noEmail, now);
  const ownerTransfers = await ownerTransfersDue(db, now);
  const exportsPurged = await purgeExpiredExports(db, deps?.storage, now);
  // الإرسال آخر شي، عشان يلحق التنبيهات اللي انكتبت في نفس الدورة.
  const delivered = deps ? await deliverPending(db, deps, now) : { processed: 0, sent: 0 };
  return {
    expired: expired.length,
    directOpened: directOpened.length,
    lateAlerted,
    ticketsOverdue,
    autoConfirmed: autoConfirmed.length,
    cancellationTimeouts: cancellationTimeouts.length,
    reminders,
    errorsPurged,
    weeklyReport,
    ownerTransfers,
    exportsPurged,
    delivered,
  };
}

/** يشغّل المهام كل دقيقة. الخطأ ينكتب في السجل وما يوقف الخادم. يرجّع دالة توقفها. */
export function startScheduledJobs(db: Db, now: () => Date, log: { error(o: unknown, m?: string): void }, deps?: JobDeps) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return; // المرة اللي قبل ما خلصت: ننتظرها
    running = true;
    try {
      await runScheduledJobs(db, now(), deps);
    } catch (err) {
      const thrown = describeThrown(err);
      log.error({ err: cleanError(thrown) }, "scheduled jobs failed");
      await recordError(db, { source: "job", ...thrown, route: "scheduled-jobs" }, now());
    } finally {
      running = false;
    }
  }, JOBS_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
