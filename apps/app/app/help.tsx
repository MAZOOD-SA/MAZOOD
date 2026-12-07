// «مساعدة»: أكثر الأسئلة لكل نوع مستخدم، وتحتها «اكتب لنا» ورسائلي (المرحلة ٦، القرار ٧٧).
// الأسئلة من الخادم (/v1/faq) لأن الفريق يعدّلها من اللوحة. لو ما وصل الخادم: النسخة المحفوظة في التطبيق.
// في الكمبيوتر تنفتح من القائمة الجانبية، وفي الجوال من «حسابي» (docs/plans/design-phase.md، القسم ٤).
import { layout, radius, spacing } from "@mazood/brand";
import { TICKET_TOPICS, type TicketTopic } from "@mazood/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import { api, LIVE } from "@/api/client";
import { errorText } from "@/api/mapping";
import { Field } from "@/components/Field";
import { IconChevronDown, IconMessageCircle, IconSend } from "@/components/icons";
import { useUiTransition } from "@/components/flow";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, focusRing, Notice, Row } from "@/components/ui";
import { FAQ, type FaqItem } from "@/data/faq";
import { useStore } from "@/data/store";
import { TICKET_STATUS_LABEL, TICKET_STATUS_TONE, TICKET_TOPIC_LABEL, type OwnTicket } from "@/data/support-labels";
import { useI18n } from "@/i18n/I18nProvider";
import { useTheme } from "@/theme/ThemeProvider";

type Faq = { factory: FaqItem[]; provider: FaqItem[] };

export default function Help() {
  const { t } = useI18n();
  const { role } = useStore();
  const [faq, setFaq] = useState<Faq>({ factory: [...FAQ.factory], provider: [...FAQ.provider] });
  useFocusEffect(
    useCallback(() => {
      api<{ faq: Faq }>("/v1/faq")
        .then((r) => setFaq(r.faq))
        .catch(() => undefined); // بدون اتصال: تبقى الأسئلة المحفوظة في التطبيق
    }, []),
  );
  const customer = role === "factory" || role === "provider";
  return (
    <Screen title={t("help")} back>
      <View style={{ gap: spacing["4"] }}>
        {role === "staff" ? (
          <>
            <FaqGroup title={t("helpForCustomers")} items={faq.factory} />
            <FaqGroup title={t("helpForProviders")} items={faq.provider} />
          </>
        ) : (
          <FaqGroup items={role === "provider" ? faq.provider : faq.factory} />
        )}
        {customer ? (
          <WriteUs />
        ) : (
          <Card style={{ flexDirection: "row", gap: spacing["3"], alignItems: "flex-start" }}>
            <ContactIcon />
            <View style={{ flex: 1, gap: spacing["1"] }}>
              <AppText weight={700}>{t("helpNoAnswer")}</AppText>
              <AppText variant="bodySm" color="inkMuted">
                {t("helpContact")}
              </AppText>
            </View>
          </Card>
        )}
      </View>
    </Screen>
  );
}

/** «اكتب لنا» ورسائلي: للعميل والمزوّد بس. الرد يوصل تنبيه ويفتح التذكرة. */
function WriteUs() {
  const { t, tl, num, relative } = useI18n();
  const { authed, role, state } = useStore();
  const [topic, setTopic] = useState<TicketTopic>("account");
  const [requestId, setRequestId] = useState<string>("none");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tickets, setTickets] = useState<OwnTicket[] | null>(null);
  const load = useCallback(() => {
    authed<{ tickets: OwnTicket[] }>("/v1/support/tickets")
      .then((r) => setTickets(r.tickets))
      .catch(() => setTickets([]));
  }, [authed]);
  useFocusEffect(load);
  // العميل يربط رسالته بطلب من طلباته الأخيرة (اختياري).
  const myRequests = role === "factory" ? state.requests.slice(0, 8) : [];

  const send = async () => {
    setBusy(true);
    setFailure(null);
    setDone(null);
    try {
      await authed("/v1/support/tickets", {
        method: "POST",
        body: { topic, body: body.trim(), ...(topic === "request" && requestId !== "none" ? { requestId } : {}) },
      });
      setBody("");
      setDone(t("ticketSent"));
      load();
    } catch (e) {
      setFailure(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: spacing["3"] }}>
      <SectionTitle title={t("writeUsTitle")} />
      <AppText variant="bodySm" color="inkMuted">
        {t("writeUsHint")}
      </AppText>
      {!LIVE && <Notice text={t("ticketDemoNote")} />}
      <AppText variant="label">{t("ticketTopic")}</AppText>
      <Chips value={topic} onChange={setTopic} options={TICKET_TOPICS.map((x) => ({ value: x, label: t(TICKET_TOPIC_LABEL[x]) }))} />
      {topic === "request" && myRequests.length > 0 && (
        <>
          <AppText variant="label">{t("ticketRequestLabel")}</AppText>
          <Chips
            value={requestId}
            onChange={setRequestId}
            options={[{ value: "none", label: t("ticketNoRequest") }, ...myRequests.map((r) => ({ value: r.id, label: tl(r.title) }))]}
          />
        </>
      )}
      <Field label={t("ticketBodyLabel")} value={body} onChangeText={setBody} multiline maxLength={2000} />
      {failure && <Notice text={failure} />}
      {done && <Notice text={done} />}
      <Button label={t("ticketSend")} icon={IconSend} disabled={busy || body.trim().length < 3} onPress={send} />

      <SectionTitle title={t("myTickets")} />
      {tickets?.length === 0 && <AppText color="inkMuted">{t("myTicketsEmpty")}</AppText>}
      {tickets?.map((x) => (
        <Card key={x.id} onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: x.id } })} style={{ gap: spacing["1"] }}>
          <Row style={{ justifyContent: "space-between" }}>
            <AppText weight={600} style={{ flex: 1 }}>
              {t("ticketNumber", { n: num(x.number) })} · {t(TICKET_TOPIC_LABEL[x.topic])}
            </AppText>
            <Badge
              label={t(TICKET_STATUS_LABEL[x.status])}
              tone={x.lastMessageBy === "staff" && x.status !== "closed" ? "action" : TICKET_STATUS_TONE[x.status]}
            />
          </Row>
          <AppText variant="caption" color="inkMuted">
            {relative(x.lastMessageAt)}
          </AppText>
        </Card>
      ))}
    </View>
  );
}

function ContactIcon() {
  const { colors } = useTheme();
  return <IconMessageCircle size={22} color={colors.inkMuted} strokeWidth={1.75} />;
}

function FaqGroup({ title, items }: { title?: string; items: readonly FaqItem[] }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: spacing["2"] }}>
      {title && <SectionTitle title={title} />}
      <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, backgroundColor: colors.surfaceRaised, overflow: "hidden" }}>
        {items.map((item, i) => (
          <FaqRow key={item.q.en} item={item} first={i === 0} />
        ))}
      </View>
    </View>
  );
}

/** سؤال ينفتح وينطوي. الجواب يطلع تحت السؤال، وقارئ الشاشة يعرف الحالة من expanded. */
function FaqRow({ item, first }: { item: FaqItem; first: boolean }) {
  const { colors } = useTheme();
  const { tl } = useI18n();
  const [open, setOpen] = useState(false);
  // السهم يدور والجواب يطلع بهدوء (١٥٠ مللي ثانية، ويقف مع «تقليل الحركة»).
  const t = useUiTransition(open);
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] });
  const answerShift = t.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] });
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: colors.line }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        accessibilityLabel={tl(item.q)}
        onPress={() => setOpen((o) => !o)}
        style={(state) => [
          {
            flexDirection: "row",
            alignItems: "center",
            gap: spacing["3"],
            minHeight: layout.touchMin + 8,
            paddingHorizontal: spacing["4"],
            paddingVertical: spacing["3"],
            backgroundColor: (state as { hovered?: boolean }).hovered ? colors.surfaceAlt : "transparent",
          },
          focusRing(state, colors),
        ]}
      >
        <AppText weight={600} style={{ flex: 1 }}>
          {tl(item.q)}
        </AppText>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <IconChevronDown size={20} color={colors.inkMuted} strokeWidth={1.75} />
        </Animated.View>
      </Pressable>
      {open && (
        <Animated.View style={{ paddingHorizontal: spacing["4"], paddingBottom: spacing["4"], opacity: t, transform: [{ translateY: answerShift }] }}>
          <AppText variant="bodySm" color="inkMuted">
            {tl(item.a)}
          </AppText>
        </Animated.View>
      )}
    </View>
  );
}
