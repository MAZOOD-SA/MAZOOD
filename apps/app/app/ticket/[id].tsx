// رسالة دعم للعميل أو المزوّد (المرحلة ٦، القرار ٧٧): الرسائل بالترتيب، وخانة الرد.
// الملاحظات الداخلية للفريق ما توصل هنا أبدًا (الخادم ما يرجّعها).
import { spacing } from "@mazood/brand";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { Field } from "@/components/Field";
import { IconSend } from "@/components/icons";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Row } from "@/components/ui";
import { useStore } from "@/data/store";
import { TICKET_STATUS_LABEL, TICKET_STATUS_TONE, TICKET_TOPIC_LABEL, type OwnTicket } from "@/data/support-labels";
import { useAction, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";

type TicketView = { ticket: OwnTicket; messages: { by: "customer" | "staff"; body: string; at: string }[] };

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, num, relative } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<TicketView>(`/v1/support/tickets/${id}`);
  const { busy, failure, done, run } = useAction(reload);
  const [reply, setReply] = useState("");
  const ticket = data?.ticket;

  return (
    <Screen title={ticket ? t("ticketNumber", { n: num(ticket.number) }) : t("myTickets")} back>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      {ticket && data && (
        <>
          <Row style={{ flexWrap: "wrap" }}>
            <Badge label={t(TICKET_STATUS_LABEL[ticket.status])} tone={TICKET_STATUS_TONE[ticket.status]} />
            <Badge label={t(TICKET_TOPIC_LABEL[ticket.topic])} tone="muted" />
          </Row>
          <View style={{ gap: spacing["2"] }}>
            {data.messages.map((m, i) => (
              <Card key={i} style={{ gap: 2 }}>
                <AppText variant="caption" color="inkMuted">
                  {m.by === "staff" ? t("ticketFromUs") : t("ticketFromYou")} · {relative(m.at)}
                </AppText>
                <AppText>{m.body}</AppText>
              </Card>
            ))}
          </View>
          <SectionTitle title={t("ticketReplyLabel")} />
          {ticket.status === "closed" && (
            <AppText variant="caption" color="inkMuted">
              {t("ticketReplyHint")}
            </AppText>
          )}
          <Field label={t("ticketBodyLabel")} value={reply} onChangeText={setReply} multiline maxLength={2000} />
          <Button
            label={t("ticketSend")}
            icon={IconSend}
            disabled={busy || reply.trim().length < 3}
            onPress={async () => {
              const ok = await run(() => authed(`/v1/support/tickets/${id}/messages`, { method: "POST", body: { body: reply.trim() } }), t("ticketReplySent"));
              if (ok) setReply("");
            }}
          />
        </>
      )}
    </Screen>
  );
}
