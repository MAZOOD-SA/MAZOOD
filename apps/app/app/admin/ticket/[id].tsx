// تذكرة دعم في اللوحة (المرحلة ٦، القرار ٧٧): الرسائل (منها الملاحظات الداخلية)، والرد أو الملاحظة، والإغلاق.
// الرد يوصل تنبيه للعميل، والملاحظة الداخلية ما توصله أبدًا. الإجراء: docs/admin/procedures/reply-to-ticket.md
import { spacing } from "@mazood/brand";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { Field } from "@/components/Field";
import { Fact } from "@/components/flow";
import { IconCheck, IconExternalLink, IconSend } from "@/components/icons";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, Row } from "@/components/ui";
import { useStore } from "@/data/store";
import { TICKET_STATUS_LABEL, TICKET_STATUS_TONE, TICKET_TOPIC_LABEL, type AdminTicket } from "@/data/support-labels";
import { useAction, useCan, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import { isolate } from "@/lib/format";

type View_ = {
  ticket: AdminTicket & { customerPhone: string | null };
  request: { id: string; category: string; status: string; title: string } | null;
  messages: { by: "customer" | "staff"; body: string; internal: boolean; at: string }[];
};

export default function AdminTicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, num, relative, digits } = useI18n();
  const { authed } = useStore();
  const allowed = useCan();
  const { data, error, reload } = useLoad<View_>(`/v1/admin/tickets/${id}`);
  const { busy, failure, done, run } = useAction(reload);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"visible" | "internal">("visible");
  const x = data?.ticket;

  return (
    <Screen
      title={x ? t("ticketNumber", { n: num(x.number) }) : t("navTickets")}
      back
      footer={
        x && x.status !== "closed" ? (
          <Button
            label={t("ticketClose")}
            icon={IconCheck}
            variant="secondary"
            full
            disabled={busy}
            onPress={() => run(() => authed(`/v1/admin/tickets/${id}/close`, { method: "POST" }), t("ticketClosedDone"))}
          />
        ) : undefined
      }
    >
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      {x && data && (
        <>
          <Row style={{ flexWrap: "wrap" }}>
            <Badge label={t(TICKET_STATUS_LABEL[x.status])} tone={TICKET_STATUS_TONE[x.status]} />
            <Badge label={t(TICKET_TOPIC_LABEL[x.topic])} tone="muted" />
            {x.overdue && <Badge label={t("ticketOverdue")} tone="bad" />}
          </Row>
          <Card style={{ gap: spacing["2"] }}>
            <Fact
              label={t("ticketCustomer")}
              value={`${isolate(x.customerName ?? "—")} · ${t(x.customerRole === "provider" ? "roleProvider" : "roleCustomer")}`}
            />
            {x.customerPhone && <Fact label={t("ticketPhone")} value={digits(`0${x.customerPhone.slice(4)}`)} />}
            {x.firstResponseMinutes !== null && x.firstResponseAt ? (
              <AppText variant="bodySm" color="inkMuted">
                {t("ticketFirstResponse", { n: num(x.firstResponseMinutes) })}
              </AppText>
            ) : x.dueAt ? (
              <AppText variant="bodySm" color={x.overdue ? "danger" : "inkMuted"}>
                {t("ticketDue", { when: relative(x.dueAt) })}
              </AppText>
            ) : null}
          </Card>
          {data.request && (
            <Card style={{ gap: spacing["1"] }}>
              <AppText variant="caption" color="inkMuted">
                {t("ticketLinkedRequest")}
              </AppText>
              <AppText weight={600}>{data.request.title}</AppText>
              {allowed("requests.view") && (
                <Button
                  label={t("ticketOpenRequest")}
                  icon={IconExternalLink}
                  variant="ghost"
                  onPress={() => router.push({ pathname: "/admin/request/[id]", params: { id: data.request!.id } })}
                />
              )}
            </Card>
          )}

          <SectionTitle title={t("ticketMessages")} />
          <View style={{ gap: spacing["2"] }}>
            {data.messages.map((m, i) => (
              <Card key={i} style={{ gap: 2 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <AppText variant="caption" color="inkMuted">
                    {m.by === "staff" ? t("staffAccount") : isolate(x.customerName ?? t("roleCustomer"))} · {relative(m.at)}
                  </AppText>
                  {m.internal && <Badge label={t("noteInternal")} tone="new" />}
                </Row>
                <AppText>{m.body}</AppText>
              </Card>
            ))}
          </View>

          <Chips
            value={kind}
            onChange={setKind}
            options={[
              { value: "visible", label: t("ticketReplyVisible") },
              { value: "internal", label: t("ticketNoteInternal") },
            ]}
          />
          <Field label={t(kind === "visible" ? "ticketReplyVisible" : "ticketNoteInternal")} value={body} onChangeText={setBody} multiline maxLength={2000} />
          <Button
            label={t("ticketSend")}
            icon={IconSend}
            variant={kind === "visible" ? "primary" : "secondary"}
            disabled={busy || body.trim().length < 3}
            onPress={async () => {
              const internal = kind === "internal";
              const ok = await run(
                () => authed(`/v1/admin/tickets/${id}/messages`, { method: "POST", body: { body: body.trim(), internal } }),
                t(internal ? "ticketNoted" : "ticketReplied"),
              );
              if (ok) setBody("");
            }}
          />
        </>
      )}
    </Screen>
  );
}
