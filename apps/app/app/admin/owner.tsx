// لوحة المالك (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم أ): المالك يفهم وضع المنصة في دقيقة من جواله.
// عمود واحد وأرقام كبيرة. للمالك بس (owner.dashboard، مقفولة)، والخادم يفحصها في كل طلب.
// الأرقام كلها من الخادم بنفس تعريفات شاشة «الأرقام»، فالرقم هنا هو نفسه هناك.
import { spacing } from "@mazood/brand";
import type { HealthAlerts, OwnerApprovalKind } from "@mazood/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices, MonthBars, ReasonDialog } from "@/components/admin";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Notice, Row } from "@/components/ui";
import { categoryById, type CategoryId } from "@/data/categories";
import { STAFF_ROLE_LABELS } from "@/data/labels";
import { useStore } from "@/data/store";
import { useAction, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";

type Approval = {
  id: string;
  kind: OwnerApprovalKind;
  payload: { fromBps?: number; toBps?: number };
  reason: string;
  requestedBy: { name: string | null; role: string };
  createdAt: string;
};
type CompareKey = "commissionHalalas" | "completedValueHalalas" | "completed" | "activeCustomers" | "activeProviders";
type Category = { category: CategoryId; requests: number; providers: number; requestsPerProvider: number | null };
type Dashboard = {
  pending: Approval[];
  compare: { days: number; items: { key: CompareKey; current: number; previous: number; changePct: number | null }[]; commissionReady: boolean };
  growth: { month: string; completed: number }[];
  health: {
    avgOffersPerRequest: number | null;
    avgMinutesToFirstOffer: number | null;
    completionRatePct: number | null;
    cancelRatePct: number | null;
    disputeRatePct: number | null;
    flags: { avgOffersPerRequest: boolean; avgMinutesToFirstOffer: boolean; cancelRatePct: boolean };
    limits: HealthAlerts;
  };
  demand: { top: Category[]; opportunities: Category[] };
  money: { subscriptionsPaidThisMonthHalalas: number; subscriptionsEndingIn30Days: number; billingReady: boolean };
  team: {
    lateVerifications: number;
    openTickets: number;
    avgFirstResponseMinutes: number | null;
    awaitingFirstOffer: number;
    staff: { userId: string; name: string | null; role: keyof typeof STAFF_ROLE_LABELS; actionsLast7Days: number; lastLoginAt: string | null }[];
  };
};

const MONEY_KEYS: CompareKey[] = ["commissionHalalas", "completedValueHalalas"];

/** سطر واحد في بطاقة: العنوان يمين والرقم يسار، وتحته سطر صغير اختياري. */
function Line({ label, value, sub, flag }: { label: string; value: string; sub?: string; flag?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Row style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
        <AppText color="inkMuted" style={{ flex: 1 }}>
          {label}
        </AppText>
        <AppText variant="h2" weight={700}>
          {value}
        </AppText>
      </Row>
      {(sub || flag) && (
        <Row style={{ justifyContent: "space-between", alignItems: "center" }}>
          {sub ? (
            <AppText variant="caption" color="inkMuted">
              {sub}
            </AppText>
          ) : (
            <View />
          )}
          {flag && <Badge label={flag} tone="bad" />}
        </Row>
      )}
    </View>
  );
}

export default function OwnerDashboard() {
  const { t, tl, num, money, relative } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<Dashboard>("/v1/admin/owner");
  const { busy, failure, done, run } = useAction(reload);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const dash = t("statNoData");
  const pct = (v: number | null) => (v == null ? dash : t("percent", { n: num(v) }));
  const bpsPct = (bps: number | undefined) => t("percent", { n: num((bps ?? 0) / 100) });
  const minutes = (m: number | null) => (m == null ? dash : m < 120 ? t("minutesShort", { n: num(m) }) : t("hoursShort", { n: num(Math.round(m / 60)) }));
  const change = (c: number | null) =>
    c == null ? t("ownerNoCompare") : c > 0 ? t("ownerUp", { n: num(c) }) : c < 0 ? t("ownerDown", { n: num(-c) }) : t("ownerSame");
  const decide = (id: string, decision: "approve" | "reject", reason?: string) =>
    run(
      () => authed(`/v1/admin/owner/approvals/${id}/decide`, { method: "POST", body: { decision, ...(reason ? { reason } : {}) } }),
      t(decision === "approve" ? "ownerApproved" : "ownerRejected"),
    );

  return (
    <Screen title={t("navOwner")}>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      {data && (
        <>
          {/* ١. بانتظار قرارك: فوق، وتختفي لو فاضية. */}
          {data.pending.length > 0 && (
            <>
              <SectionTitle title={t("ownerPending")} />
              {data.pending.map((a) => (
                <Card key={a.id} style={{ gap: spacing["2"] }}>
                  <AppText weight={700}>{t(a.kind === "commission_change" ? "ownerKindCommission" : "ownerKindRefund")}</AppText>
                  {a.kind === "commission_change" && (
                    <AppText variant="h2" weight={700}>
                      {t("ownerCommissionChange", { from: bpsPct(a.payload.fromBps), to: bpsPct(a.payload.toBps) })}
                    </AppText>
                  )}
                  <AppText>{a.reason}</AppText>
                  <AppText variant="caption" color="inkMuted">
                    {t("ownerRequestedBy", {
                      name: a.requestedBy.name ?? tl(STAFF_ROLE_LABELS[a.requestedBy.role as keyof typeof STAFF_ROLE_LABELS]),
                      when: relative(a.createdAt),
                    })}
                  </AppText>
                  <Row style={{ gap: spacing["2"], flexWrap: "wrap" }}>
                    <Button label={t("ownerApprove")} disabled={busy} onPress={() => decide(a.id, "approve")} />
                    <Button label={t("ownerReject")} variant="secondary" disabled={busy} onPress={() => setRejecting(a.id)} />
                  </Row>
                </Card>
              ))}
            </>
          )}

          {/* ٢. هذا الشهر مقابل اللي قبله (أول X يوم مقابل أول X يوم). */}
          <SectionTitle title={t("ownerCompareTitle", { n: num(data.compare.days) })} />
          <Card style={{ gap: spacing["3"] }}>
            {data.compare.items.map((i) => {
              const later = i.key === "commissionHalalas" && !data.compare.commissionReady;
              const fmt = MONEY_KEYS.includes(i.key) ? money : num;
              return (
                <Line
                  key={i.key}
                  label={t(`ownerCmp${i.key}` as StringKey)}
                  value={later ? dash : fmt(i.current)}
                  sub={later ? t("ownerWithBilling") : `${change(i.changePct)} · ${t("statVsLast", { v: fmt(i.previous) })}`}
                />
              );
            })}
          </Card>

          {/* ٣. النمو */}
          <SectionTitle title={t("ownerGrowth")} />
          <MonthBars caption={t("ownerGrowthCaption")} data={data.growth.map((m) => ({ month: m.month, value: m.completed }))} />
          <Button label={t("ownerOpenStats")} variant="ghost" onPress={() => router.push("/admin/stats")} />

          {/* ٤. صحة المنصة: الرقم اللي برا الحد معه كلمة «برا الحد»، مو لون بس. */}
          <SectionTitle title={t("ownerHealth")} />
          <Card style={{ gap: spacing["3"] }}>
            <Line
              label={t("statAvgOffers")}
              value={data.health.avgOffersPerRequest == null ? dash : num(data.health.avgOffersPerRequest)}
              flag={data.health.flags.avgOffersPerRequest ? t("ownerOutOfRange") : undefined}
            />
            <Line
              label={t("statFirstOffer")}
              value={minutes(data.health.avgMinutesToFirstOffer)}
              flag={data.health.flags.avgMinutesToFirstOffer ? t("ownerOutOfRange") : undefined}
            />
            <Line label={t("statCompletionRate")} value={pct(data.health.completionRatePct)} />
            <Line
              label={t("statCancelRate")}
              value={pct(data.health.cancelRatePct)}
              flag={data.health.flags.cancelRatePct ? t("ownerOutOfRange") : undefined}
            />
            <Line label={t("statDisputeRate")} value={pct(data.health.disputeRatePct)} />
          </Card>

          {/* ٥. العرض والطلب */}
          <SectionTitle title={t("ownerDemand")} />
          <Card style={{ gap: spacing["2"] }}>
            <AppText variant="label">{t("ownerTopCategories")}</AppText>
            {data.demand.top.length === 0 && <AppText color="inkMuted">{dash}</AppText>}
            {data.demand.top.map((c) => (
              <Line key={c.category} label={tl(categoryById(c.category).name)} value={num(c.requests)} sub={t("statCatProviders", { n: num(c.providers) })} />
            ))}
          </Card>
          <Card style={{ gap: spacing["2"] }}>
            <AppText variant="label">{t("ownerOpportunities")}</AppText>
            {data.demand.opportunities.length === 0 && <AppText color="inkMuted">{t("ownerNoOpportunities")}</AppText>}
            {data.demand.opportunities.map((c) => (
              <AppText key={c.category}>
                {tl(categoryById(c.category).name)} · {t("statCatRequests", { n: num(c.requests) })} · {t("statCatProviders", { n: num(c.providers) })}
              </AppText>
            ))}
          </Card>

          {/* ٦. الفلوس: اللي ما انبنى يقول «تجي مع الفوترة» بدل صفر يوهم. */}
          <SectionTitle title={t("ownerMoney")} />
          <Card style={{ gap: spacing["3"] }}>
            <Line label={t("ownerSubsPaid")} value={money(data.money.subscriptionsPaidThisMonthHalalas)} />
            <Line label={t("ownerSubsEnding")} value={num(data.money.subscriptionsEndingIn30Days)} />
            {!data.money.billingReady &&
              (["ownerBalance", "ownerFactoriesDue", "ownerProvidersDue"] as const).map((k) => (
                <Line key={k} label={t(k)} value={dash} sub={t("ownerWithBilling")} />
              ))}
          </Card>

          {/* ٧. أداء الفريق */}
          <SectionTitle title={t("ownerTeam")} />
          <Card style={{ gap: spacing["3"] }}>
            <Line label={t("ownerLateVerifications")} value={num(data.team.lateVerifications)} />
            <Line label={t("ownerOpenTickets")} value={num(data.team.openTickets)} />
            <Line label={t("ownerAvgFirstReply")} value={minutes(data.team.avgFirstResponseMinutes)} />
            <Line label={t("ownerAwaitingOffer")} value={num(data.team.awaitingFirstOffer)} />
          </Card>
          <Card style={{ gap: spacing["2"] }}>
            <AppText variant="label">{t("ownerStaffActivity")}</AppText>
            {data.team.staff.map((s) => (
              <View key={s.userId} style={{ gap: 2 }}>
                <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <AppText weight={600}>{s.name ?? tl(STAFF_ROLE_LABELS[s.role])}</AppText>
                  <AppText>{t("ownerStaffActions", { n: num(s.actionsLast7Days) })}</AppText>
                </Row>
                <AppText variant="caption" color="inkMuted">
                  {tl(STAFF_ROLE_LABELS[s.role])} · {s.lastLoginAt ? t("ownerLastLogin", { when: relative(s.lastLoginAt) }) : t("ownerNeverLoggedIn")}
                </AppText>
              </View>
            ))}
          </Card>

          <Button label={t("ownerTeamQueue")} variant="secondary" onPress={() => router.push("/admin")} />
          {/* التقرير الأسبوعي، وتصدير كل البيانات، ونقل الملكية. */}
          <Button label={t("navOwnerControl")} variant="secondary" onPress={() => router.push("/admin/owner-control")} />
        </>
      )}
      {!data && !error && <Notice text={t("loading")} />}

      <ReasonDialog
        visible={!!rejecting}
        title={t("ownerRejectTitle")}
        confirmLabel={t("ownerReject")}
        danger
        busy={busy}
        error={failure}
        onCancel={() => setRejecting(null)}
        onSubmit={async (reason) => {
          const ok = await decide(rejecting!, "reject", reason);
          if (ok) setRejecting(null);
          return ok;
        }}
      />
    </Screen>
  );
}
