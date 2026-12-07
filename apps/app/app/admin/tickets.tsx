// تذاكر الدعم لخدمة العملاء (المرحلة ٦، القرار ٧٧): اللي تنتظر ردّنا أول، والأقدم أول.
// الإجراء المكتوب: docs/admin/procedures/reply-to-ticket.md
import { spacing } from "@mazood/brand";
import type { TicketStatus } from "@mazood/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ExportButton } from "@/components/admin";
import { Screen } from "@/components/layout";
import { AppText, Badge, Card, Chips, Notice, Row } from "@/components/ui";
import { TICKET_STATUS_LABEL, TICKET_STATUS_TONE, TICKET_TOPIC_LABEL, type AdminTicket } from "@/data/support-labels";
import { useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import { isolate } from "@/lib/format";

type Filter = "open" | TicketStatus | "all";

export default function TicketsScreen() {
  const { t, num, relative } = useI18n();
  const [status, setStatus] = useState<Filter>("open");
  const { data, error } = useLoad<{ tickets: AdminTicket[] }>(`/v1/admin/tickets?status=${status}`);
  return (
    <Screen title={t("navTickets")} back>
      {error && <Notice text={t(error)} />}
      <AppText variant="bodySm" color="inkMuted">
        {t("ticketsHint")}
      </AppText>
      <Chips
        value={status}
        onChange={setStatus}
        options={[
          { value: "open", label: t("ticketsFilterOpen") },
          { value: "new", label: t("ticketStatusNew") },
          { value: "in_progress", label: t("ticketStatusInProgress") },
          { value: "closed", label: t("ticketStatusClosed") },
          { value: "all", label: t("admFilterAll") },
        ]}
      />
      <ExportButton path={`/v1/admin/export/tickets?status=${status}`} />
      <View style={{ gap: spacing["2"] }}>
        {data?.tickets.length === 0 && <AppText color="inkMuted">{t("ticketsEmpty")}</AppText>}
        {data?.tickets.map((x) => (
          <Card key={x.id} onPress={() => router.push({ pathname: "/admin/ticket/[id]", params: { id: x.id } })} style={{ gap: spacing["1"] }}>
            <Row style={{ justifyContent: "space-between" }}>
              <AppText weight={600} style={{ flex: 1 }}>
                {t("ticketNumber", { n: num(x.number) })} · {t(TICKET_TOPIC_LABEL[x.topic])}
              </AppText>
              <Row>
                {x.overdue && <Badge label={t("ticketOverdue")} tone="bad" />}
                {x.awaitingUs && !x.overdue && <Badge label={t("ticketAwaitingUs")} tone="action" />}
                <Badge label={t(TICKET_STATUS_LABEL[x.status])} tone={TICKET_STATUS_TONE[x.status]} />
              </Row>
            </Row>
            <AppText variant="bodySm" color="inkMuted">
              {isolate(x.customerName ?? "—")} · {t(x.customerRole === "provider" ? "roleProvider" : "roleCustomer")}
            </AppText>
            <AppText variant="bodySm" numberOfLines={2}>
              {x.preview}
            </AppText>
            <AppText variant="caption" color="inkMuted">
              {relative(x.lastMessageAt)}
            </AppText>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
