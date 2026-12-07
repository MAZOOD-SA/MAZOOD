// تفاصيل طلب في اللوحة (المرحلة ٦، القرار ٧٧): الطلب والعميل، والعروض، والبلاغات والرسائل المرتبطة،
// وملاحظات الفريق الداخلية، والخط الزمني. والإلغاء قبل البدء للمدير العام والمالك بسبب يوصل للطرفين.
// الإجراء المكتوب: docs/admin/procedures/cancel-request-from-admin.md
import { spacing } from "@mazood/brand";
import type { RequestStatus } from "@mazood/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import type { TimelineEvent } from "@/api/types";
import { ActionNotices, ReasonDialog } from "@/components/admin";
import { RequestStatusBadge } from "@/components/domain";
import { Field } from "@/components/Field";
import { Fact, Timeline } from "@/components/flow";
import { IconBan, IconPlus } from "@/components/icons";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Row } from "@/components/ui";
import { categoryById, type CategoryId } from "@/data/categories";
import { useStore } from "@/data/store";
import { TICKET_STATUS_LABEL } from "@/data/support-labels";
import { useAction, useCan, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import { isolate } from "@/lib/format";
import type { TicketStatus } from "@mazood/shared";

type Details = {
  request: {
    id: string;
    category: CategoryId;
    details: string;
    location: string;
    area: string | null;
    status: RequestStatus;
    createdAt: string;
    factory: { id: string; name: string | null; kind: string | null };
  };
  offers: { id: string; providerName: string; priceHalalas: number; status: string; createdAt: string }[];
  orders: { providerName: string; priceHalalas: number; state: string; acceptedAt: string; startedAt: string | null }[];
  disputes: { id: string; number: number; status: string }[];
  tickets: { id: string; number: number; status: TicketStatus }[];
  notes: { by: string; body: string; at: string }[];
  timeline: TimelineEvent[];
  canCancel: boolean;
};

export default function AdminRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tl, num, money, relative } = useI18n();
  const { authed } = useStore();
  const allowed = useCan();
  const { data, error, reload } = useLoad<Details>(`/v1/admin/requests/${id}`);
  const { busy, failure, done, run } = useAction(reload);
  const [note, setNote] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const r = data?.request;

  return (
    <Screen
      title={t("admReqDetails")}
      back
      footer={
        data?.canCancel ? (
          <Button label={t("admReqCancel")} icon={IconBan} variant="secondary" tone="danger" full disabled={busy} onPress={() => setCancelling(true)} />
        ) : undefined
      }
    >
      <ActionNotices error={error ? t(error) : null} failure={cancelling ? null : failure} done={done} />
      {r && data && (
        <>
          <Row style={{ flexWrap: "wrap" }}>
            <RequestStatusBadge status={r.status} />
            <Badge label={tl(categoryById(r.category).name)} tone="muted" />
          </Row>
          <Card style={{ gap: spacing["2"] }}>
            <Fact label={t("admReqCustomer")} value={isolate(r.factory.name ?? "—")} />
            <Fact label="#" value={r.id} ltr />
            <AppText>{r.details}</AppText>
            <AppText variant="caption" color="inkMuted">
              {r.area ?? r.location} · {relative(r.createdAt)}
            </AppText>
            {allowed("customers.view") && (
              <Button
                label={t("lateOpenCustomer")}
                variant="ghost"
                onPress={() => router.push({ pathname: "/admin/customer/[id]", params: { id: r.factory.id } })}
              />
            )}
          </Card>

          <SectionTitle title={t("admReqOffersTitle")} />
          {data.offers.length === 0 && <AppText color="inkMuted">{t("admReqNoOffers")}</AppText>}
          <View style={{ gap: spacing["2"] }}>
            {data.offers.map((o) => (
              <Card key={o.id} style={{ gap: 2 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <AppText weight={600} style={{ flex: 1 }}>
                    {isolate(o.providerName)}
                  </AppText>
                  <AppText weight={600}>{money(o.priceHalalas)}</AppText>
                </Row>
                <AppText variant="caption" color="inkMuted">
                  {relative(o.createdAt)}
                </AppText>
              </Card>
            ))}
          </View>
          {data.orders[0] && (
            <Card style={{ gap: spacing["1"] }}>
              <Fact label={t("admReqProvider")} value={isolate(data.orders[0].providerName)} />
              <Fact label={t("admAgreedPrice")} value={money(data.orders[0].priceHalalas)} />
            </Card>
          )}

          {(data.disputes.length > 0 || data.tickets.length > 0) && (
            <>
              <SectionTitle title={t("admReqRelated")} />
              <View style={{ gap: spacing["2"] }}>
                {data.disputes.map((d) => (
                  <Card
                    key={d.id}
                    onPress={allowed("disputes.manage") ? () => router.push({ pathname: "/admin/dispute/[id]", params: { id: d.id } }) : undefined}
                  >
                    <AppText>{t("admReqDispute", { n: num(d.number) })}</AppText>
                  </Card>
                ))}
                {data.tickets.map((x) => (
                  <Card
                    key={x.id}
                    onPress={allowed("support.tickets") ? () => router.push({ pathname: "/admin/ticket/[id]", params: { id: x.id } }) : undefined}
                  >
                    <AppText>
                      {t("ticketNumber", { n: num(x.number) })} · {t(TICKET_STATUS_LABEL[x.status])}
                    </AppText>
                  </Card>
                ))}
              </View>
            </>
          )}

          <SectionTitle title={t("admReqNotes")} />
          <AppText variant="caption" color="inkMuted">
            {t("admReqNotesHint")}
          </AppText>
          <View style={{ gap: spacing["2"] }}>
            {data.notes.map((n, i) => (
              <Card key={i} style={{ gap: 2 }}>
                <AppText variant="caption" color="inkMuted">
                  {t("staffAccount")} · {relative(n.at)}
                </AppText>
                <AppText>{n.body}</AppText>
              </Card>
            ))}
          </View>
          <Field label={t("noteBody")} value={note} onChangeText={setNote} multiline maxLength={1000} />
          <Button
            label={t("admAddNote")}
            icon={IconPlus}
            variant="secondary"
            disabled={busy || note.trim().length < 3}
            onPress={async () => {
              const ok = await run(() => authed(`/v1/admin/requests/${id}/notes`, { method: "POST", body: { body: note.trim() } }), t("noteAdded"));
              if (ok) setNote("");
            }}
          />

          <SectionTitle title={t("timelineTitle")} />
          <Timeline events={data.timeline} />
        </>
      )}

      <ReasonDialog
        visible={cancelling}
        title={t("admReqCancel")}
        confirmLabel={t("admReqCancel")}
        minLength={5}
        busy={busy}
        error={failure}
        onCancel={() => setCancelling(false)}
        onSubmit={async (reason) => {
          const ok = await run(() => authed(`/v1/admin/requests/${id}/cancel`, { method: "POST", body: { reason } }), t("admReqCancelled"));
          if (ok) setCancelling(false);
          return ok;
        }}
      >
        <AppText variant="bodySm" color="inkMuted">
          {t("admReqCancelHint")}
        </AppText>
      </ReasonDialog>
    </Screen>
  );
}
