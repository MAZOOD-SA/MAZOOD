// لوحة المالك و«بانتظار قرارك» (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم أ وب).
//
// القاعدة: لوحة المالك ما تحسب أرقام جديدة بتعريف ثاني. «صحة المنصة» و«العرض والطلب» والنمو من serviceStats
// (نفس شاشة «الأرقام»)، و«هذا الشهر مقابل اللي قبله» من periodTotals اللي تمشي على نفس تعريفات serviceStats
// بس على فترة نحددها (أول X يوم من الشهر مقابل أول X يوم من اللي قبله)، والاختبار يتأكد إنهم يطابقون بعض لشهر كامل.
import {
  addWorkingMinutes,
  changePct,
  healthFlags,
  isOpportunity,
  type CommissionProposalBody,
  type OwnerApprovalKind,
  type OwnerApprovalStatus,
  type OwnerDecisionBody,
} from "@mazood/shared";
import type { SessionUser } from "./auth.ts";
import { audit } from "./audit.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";
import { lateRequests } from "./late-requests.ts";
import { notify } from "./notify.ts";
import { serviceStats } from "./routes/platform-admin.ts";
import { getSettings, writeSetting } from "./settings.ts";

const RIYADH_MS = 3 * 3600_000;

// ───────── الفترات بتوقيت الرياض ─────────

/** بداية الشهر بتوقيت الرياض (كـ Date بتوقيت UTC). offset: -1 = الشهر اللي قبل. */
export function riyadhMonthStart(now: Date, offset = 0): Date {
  const local = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, 1) - RIYADH_MS);
}

/**
 * «هذا الشهر مقابل اللي قبله» بإنصاف: من أول الشهر للحين، مقابل نفس المدة من أول الشهر اللي قبل
 * (ولا تعدّي آخر الشهر اللي قبل). كذا ما يطلع كل شهر «نازل» في أوله.
 */
export function comparisonWindows(now: Date) {
  const curStart = riyadhMonthStart(now);
  const prevStart = riyadhMonthStart(now, -1);
  const elapsed = now.getTime() - curStart.getTime();
  const prevEnd = new Date(Math.min(prevStart.getTime() + elapsed, curStart.getTime()));
  return { current: { from: curStart, to: now }, previous: { from: prevStart, to: prevEnd } };
}

/**
 * أرقام فترة [from, to) بنفس تعريفات serviceStats:
 * - المكتمل وقيمته: الطلبات اللي تأكد استلامها في الفترة.
 * - العملاء النشطين: رفعوا طلب في الفترة. والمزوّدين النشطين: أرسلوا عرض في الفترة.
 * - إيراد العمولة صفر لين تنبني العمولة (المرحلة ٥، القرار ٥٠)، مثل «الأرقام».
 */
export async function periodTotals(db: Db, from: Date, to: Date) {
  const [r] = await db.query<{ completed: number; value: string; customers: number; providers: number; requests: number }>(
    `SELECT (SELECT count(*)::int FROM orders o WHERE o.confirmed_at >= $1 AND o.confirmed_at < $2) AS completed,
            (SELECT COALESCE(sum(o.price_halalas), 0)::text FROM orders o WHERE o.confirmed_at >= $1 AND o.confirmed_at < $2) AS value,
            (SELECT count(DISTINCT r.factory_id)::int FROM requests r WHERE r.created_at >= $1 AND r.created_at < $2) AS customers,
            (SELECT count(DISTINCT o.provider_id)::int FROM offers o WHERE o.created_at >= $1 AND o.created_at < $2) AS providers,
            (SELECT count(*)::int FROM requests r WHERE r.created_at >= $1 AND r.created_at < $2) AS requests`,
    [from, to],
  );
  return {
    commissionHalalas: 0,
    completedValueHalalas: Number(r.value),
    completed: r.completed,
    activeCustomers: r.customers,
    activeProviders: r.providers,
    requests: r.requests,
  };
}

// ───────── «بانتظار قرارك» ─────────

type ApprovalRow = {
  id: string;
  kind: OwnerApprovalKind;
  payload: Record<string, unknown>;
  reason: string;
  requested_by: string;
  requested_role: string;
  requester_name: string | null;
  status: OwnerApprovalStatus;
  created_at: Date;
  decided_at: Date | null;
  decision_note: string | null;
};

const APPROVAL_SELECT = `
  SELECT a.*, u.display_name AS requester_name
    FROM owner_approvals a JOIN users u ON u.id = a.requested_by`;

function approvalView(a: ApprovalRow) {
  return {
    id: a.id,
    kind: a.kind,
    payload: a.payload,
    reason: a.reason,
    requestedBy: { name: a.requester_name, role: a.requested_role },
    status: a.status,
    createdAt: new Date(a.created_at).toISOString(),
    decidedAt: a.decided_at ? new Date(a.decided_at).toISOString() : null,
    decisionNote: a.decision_note,
  };
}
export type OwnerApproval = ReturnType<typeof approvalView>;

export async function pendingApprovals(db: Db): Promise<OwnerApproval[]> {
  const rows = await db.query<ApprovalRow>(`${APPROVAL_SELECT} WHERE a.status = 'pending' ORDER BY a.created_at LIMIT 200`);
  return rows.map(approvalView);
}

/**
 * آخر اقتراح عمولة (ينتظر أو انرد عليه)، عشان المدير العام يشوف وضعه في شاشة الإعدادات.
 * المسحوب ما يُعرض: انسحب لأن اقتراح أحدث حل محله.
 */
export async function latestCommissionProposal(db: Db): Promise<OwnerApproval | null> {
  const [row] = await db.query<ApprovalRow>(
    `${APPROVAL_SELECT} WHERE a.kind = 'commission_change' AND a.status <> 'withdrawn' ORDER BY a.created_at DESC, a.decided_at DESC NULLS FIRST LIMIT 1`,
  );
  return row ? approvalView(row) : null;
}

/** المالك (الفعّال). ينبلّغ لما يوصل شي جديد لقائمته. */
async function ownerUsers(db: Db): Promise<string[]> {
  return (await db.query<{ user_id: string }>("SELECT user_id FROM staff WHERE active AND role = 'owner'")).map((r) => r.user_id);
}

const pctTitle = (bps: number) => `${bps / 100}%`;

/**
 * المدير العام يقترح نسبة عمولة جديدة مع السبب. المالك نفسه يغيّرها مباشرة من الإعدادات، فما يقترح.
 * اقتراح واحد ينتظر بالكثير: الجديد يسحب القديم (والسحب ينكتب في السجل).
 */
export async function proposeCommission(db: Db, user: SessionUser, body: CommissionProposalBody, now: Date): Promise<OwnerApproval> {
  if (user.staffRole === "owner") throw new ApiError(400, "owner_sets_directly");
  const fromBps = (await getSettings(db)).market.commissionBps;
  if (fromBps === body.commissionBps) throw new ApiError(400, "commission_unchanged");
  const id = await db.tx(async (t) => {
    const old = await t.query<{ id: string }>(
      "UPDATE owner_approvals SET status='withdrawn', decided_at=$1 WHERE kind='commission_change' AND status='pending' RETURNING id",
      [now],
    );
    for (const o of old) await audit(t, actorOf(user), "owner_approval.withdrawn", { type: "owner_approval", id: o.id }, { replacedBy: "new_proposal" });
    const [row] = await t.query<{ id: string }>(
      `INSERT INTO owner_approvals (kind, payload, reason, requested_by, requested_role, created_at)
       VALUES ('commission_change', $1, $2, $3, $4, $5) RETURNING id`,
      [JSON.stringify({ fromBps, toBps: body.commissionBps }), body.reason, user.id, user.staffRole ?? user.role, now],
    );
    await audit(
      t,
      actorOf(user),
      "owner_approval.requested",
      { type: "owner_approval", id: row.id },
      { kind: "commission_change", fromBps, toBps: body.commissionBps },
    );
    await notify(t, await ownerUsers(t), "owner_approval_needed", { title: `العمولة ${pctTitle(body.commissionBps)}`, link: { screen: "owner" } }, now);
    return row.id;
  });
  const [row] = await db.query<ApprovalRow>(`${APPROVAL_SELECT} WHERE a.id = $1`, [id]);
  return approvalView(row);
}

/**
 * قرار المالك: وافق أو ارفض (الرفض بسبب). الموافقة على العمولة تغيّرها فعلًا في نفس العملية،
 * فما يصير «وافقت» والنسبة ما تغيّرت. القرار ينكتب في السجل ويوصل تنبيه للي طلبه.
 */
export async function decideApproval(db: Db, owner: SessionUser, id: string, body: OwnerDecisionBody, now: Date): Promise<OwnerApproval> {
  await db.tx(async (t) => {
    const [a] = await t.query<ApprovalRow>("SELECT * FROM owner_approvals WHERE id=$1 FOR UPDATE", [id]);
    if (!a) throw new ApiError(404, "not_found");
    if (a.status !== "pending") throw new ApiError(409, "approval_not_pending");
    const approve = body.decision === "approve";
    if (approve && a.kind === "refund") {
      // الاسترجاع المالي يتنفّذ مع الفوترة (المرحلة ٥). لين ذاك ما فيه شي ينتظر من هذا النوع أصلًا.
      throw new ApiError(409, "refunds_not_ready");
    }
    if (approve && a.kind === "commission_change") {
      const { toBps } = a.payload as { toBps: number };
      const settings = await getSettings(t);
      await writeSetting(t, actorOf(owner), "market", { ...settings.market, commissionBps: toBps });
    }
    await t.query("UPDATE owner_approvals SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5 WHERE id=$1", [
      id,
      approve ? "approved" : "rejected",
      owner.id,
      now,
      body.reason ?? null,
    ]);
    await audit(
      t,
      actorOf(owner),
      approve ? "owner_approval.approved" : "owner_approval.rejected",
      { type: "owner_approval", id },
      {
        kind: a.kind,
        ...(body.reason ? { reason: body.reason } : {}),
      },
    );
    const title = a.kind === "commission_change" ? `العمولة ${pctTitle((a.payload as { toBps: number }).toBps)}` : "استرجاع";
    await notify(t, [a.requested_by], "owner_decided", { title, link: { screen: "admin_settings" } }, now);
  });
  const [row] = await db.query<ApprovalRow>(`${APPROVAL_SELECT} WHERE a.id = $1`, [id]);
  return approvalView(row);
}

// ───────── لوحة المالك ─────────

/** طلبات توثيق المزوّدين المتأخرة: مستند ينتظر المراجعة من أكثر من يوم دوام (من workStartHour لـ workEndHour). */
async function lateVerifications(db: Db, now: Date): Promise<number> {
  const s = await getSettings(db);
  const [start, end] = s.workStartHour < s.workEndHour ? [s.workStartHour, s.workEndHour] : [0, 24];
  const rows = await db.query<{ since: Date }>(
    `SELECT min(d.created_at) AS since FROM provider_documents d JOIN providers p ON p.id = d.provider_id
      WHERE d.status = 'pending' AND p.status IN ('pending', 'verified') GROUP BY p.id`,
  );
  return rows.filter((r) => addWorkingMinutes(new Date(r.since), (end - start) * 60, start, end) <= now).length;
}

/** الفريق: عدد إجراءات كل موظف فعّال آخر ٧ أيام (من سجل الإجراءات)، وآخر دخول. بدون أي بيانات عن العملاء. */
async function staffActivity(db: Db, now: Date) {
  const rows = await db.query<{ user_id: string; name: string | null; role: string; actions: number; last_login_at: Date | null }>(
    `SELECT s.user_id, u.display_name AS name, s.role,
            (SELECT count(*)::int FROM audit_log a WHERE a.actor_id = s.user_id AND a.at > $1::timestamptz - interval '7 days') AS actions,
            u.last_login_at
       FROM staff s JOIN users u ON u.id = s.user_id
      WHERE s.active
      ORDER BY actions DESC, u.display_name`,
    [now],
  );
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    role: r.role,
    actionsLast7Days: r.actions,
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
  }));
}

/** التذاكر المفتوحة، ومتوسط أول رد (دقائق) للتذاكر اللي انفتحت آخر ٣٠ يوم وانرد عليها. */
async function ticketHealth(db: Db, now: Date) {
  const [r] = await db.query<{ open: number; avg: string | null }>(
    `SELECT (SELECT count(*)::int FROM support_tickets WHERE status <> 'closed') AS open,
            (SELECT avg(extract(epoch FROM first_response_at - created_at) / 60)::text FROM support_tickets
              WHERE first_response_at IS NOT NULL AND created_at > $1::timestamptz - interval '30 days') AS avg`,
    [now],
  );
  return { openTickets: r.open, avgFirstResponseMinutes: r.avg == null ? null : Math.round(Number(r.avg)) };
}

/** اشتراكات السوق: المدفوع هذا الشهر (حسب تاريخ الدفع)، وعدد البائعين اللي ينتهي اشتراكهم خلال ٣٠ يوم. */
async function marketMoney(db: Db, now: Date) {
  const month = new Date(now.getTime() + RIYADH_MS).toISOString().slice(0, 7);
  const [r] = await db.query<{ paid: string; ending: number }>(
    `SELECT (SELECT COALESCE(sum(p.amount_halalas), 0)::text FROM subscription_payments p WHERE to_char(p.paid_on, 'YYYY-MM') = $2) AS paid,
            (SELECT count(*)::int FROM sellers s
              WHERE s.status = 'verified'
                AND (SELECT max(sub.ends_at) FROM subscriptions sub WHERE sub.subject_type = 'factory' AND sub.subject_id = s.factory_id)
                    BETWEEN $1::timestamptz AND $1::timestamptz + interval '30 days') AS ending`,
    [now, month],
  );
  return { subscriptionsPaidThisMonthHalalas: Number(r.paid), subscriptionsEndingIn30Days: r.ending };
}

export async function ownerDashboard(db: Db, now: Date) {
  const settings = await getSettings(db);
  const stats = await serviceStats(db, now);
  const cur = stats.months[stats.months.length - 1];
  const windows = comparisonWindows(now);
  const [current, previous] = [
    await periodTotals(db, windows.current.from, windows.current.to),
    await periodTotals(db, windows.previous.from, windows.previous.to),
  ];
  const compareKeys = ["commissionHalalas", "completedValueHalalas", "completed", "activeCustomers", "activeProviders"] as const;
  const health = { avgOffersPerRequest: cur.avgOffersPerRequest, avgMinutesToFirstOffer: cur.avgMinutesToFirstOffer, cancelRatePct: cur.cancelRatePct };
  const withDemand = stats.categories.filter((c) => c.requests > 0);

  return {
    pending: await pendingApprovals(db),
    compare: {
      days: Math.max(1, Math.ceil((now.getTime() - windows.current.from.getTime()) / 86400_000)),
      items: compareKeys.map((key) => ({ key, current: current[key], previous: previous[key], changePct: changePct(current[key], previous[key]) })),
      // العمولة ما انبنت للحين: الرقم صفر والواجهة تكتب «تجي مع الفوترة».
      commissionReady: false,
    },
    growth: stats.months.slice(-6).map((m) => ({ month: m.month, completed: m.completed })),
    health: {
      ...health,
      completionRatePct: cur.completionRatePct,
      disputeRatePct: cur.disputeRatePct,
      flags: healthFlags(health, settings.healthAlerts),
      limits: settings.healthAlerts,
    },
    demand: {
      top: withDemand.slice(0, 3),
      opportunities: stats.categories.filter(isOpportunity),
    },
    money: {
      ...(await marketMoney(db, now)),
      // رصيد المنصة والمستحقات على المصانع والمبالغ للمزوّدين: تجي مع الفوترة (المرحلة ٥، القرار ٥٠).
      // ما نعرض أصفار توهم المالك إن المبالغ صفر فعلًا.
      billingReady: false,
    },
    team: {
      lateVerifications: await lateVerifications(db, now),
      ...(await ticketHealth(db, now)),
      awaitingFirstOffer: (await lateRequests(db, now)).length,
      staff: await staffActivity(db, now),
    },
  };
}
