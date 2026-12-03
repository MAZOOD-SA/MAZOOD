// روابط الدعوة (القرار ٦٦، docs/plans/launch-readiness.md البند ج١):
// إنشاء رابط للعملاء أو المزوّدين بمصدر (مثل «الشريك، الموجة ١»)، ونسخه، وإيقافه،
// والأرقام لكل مصدر: كم انفتح، وكم سجّل، وكم بدأ (العميل رفع طلب، والمزوّد توثّق).
// روابط «ادعُ مزوّدك» اللي ينشئها العملاء تظهر هنا بعد، تحت مصدر «دعوة من عميل».
import { spacing } from "@mazood/brand";
import { containsContactInfo, type InviteKind } from "@mazood/shared";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Field } from "@/components/Field";
import { IconBan, IconLink } from "@/components/icons";
import { InviteCountsRow, InviteLinkActions, type InviteView } from "@/components/invites";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, Row } from "@/components/ui";
import { useStore } from "@/data/store";
import { useAction, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";

type SourceRow = { source: string; kind: InviteKind; links: number; opens: number; signups: number; activated: number };

export default function InvitesScreen() {
  const { t, relative, num } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<{ invites: InviteView[]; sources: SourceRow[] }>("/v1/admin/invites");
  const { busy, failure, done, run, setFailure } = useAction(reload);
  const [kind, setKind] = useState<InviteKind>("customer");
  const [source, setSource] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<InviteView | null>(null);
  const kindLabel = (k: InviteKind) => t(k === "provider" ? "invitesKindProvider" : "invitesKindCustomer");

  function create() {
    const s = source.trim();
    if (s.length < 2) return setFailure(t("errValidation"));
    // الأرقام والأسماء تبقى عند الشريك: ما نقبل رقم جوال أو إيميل في المصدر (والخادم يرفضه بعد).
    if (containsContactInfo(s)) return setFailure(t("errContactInfo"));
    run(
      () => authed<{ invite: InviteView }>("/v1/admin/invites", { method: "POST", body: { kind, source: s } }),
      (r) => {
        setCreated(r.invite.code);
        setSource("");
        return t("invitesCreated");
      },
    );
  }

  const live = data?.invites.filter((i) => !i.revokedAt) ?? [];
  const stopped = data?.invites.filter((i) => i.revokedAt) ?? [];

  return (
    <Screen title={t("navInvites")} back width="page">
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      <AppText variant="bodySm" color="inkMuted">
        {t("invitesHint")}
      </AppText>

      <Card style={{ gap: spacing["3"] }}>
        <AppText weight={700}>{t("invitesNew")}</AppText>
        <Chips
          value={kind}
          onChange={setKind}
          options={[
            { value: "customer", label: t("invitesKindCustomer") },
            { value: "provider", label: t("invitesKindProvider") },
          ]}
        />
        <Field
          label={t("invitesSource")}
          value={source}
          onChangeText={setSource}
          placeholder={t("invitesSourcePlaceholder")}
          maxLength={60}
          onSubmitEditing={create}
        />
        <Button label={t("invitesCreate")} icon={IconLink} variant="accent" onPress={create} disabled={busy} />
        {created && <InviteLinkActions code={created} message={kind === "provider" ? t("inviteProviderTitle") : t("inviteCustomerTitle")} />}
      </Card>

      {(data?.sources.length ?? 0) > 0 && (
        <View style={{ gap: spacing["2"] }}>
          <SectionTitle title={t("invitesBySource")} />
          {data!.sources.map((s) => (
            <Card key={`${s.kind}:${s.source}`} style={{ gap: spacing["2"] }}>
              <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <AppText weight={600} style={{ flex: 1 }}>
                  {s.source}
                </AppText>
                <Badge label={kindLabel(s.kind)} tone="muted" />
              </Row>
              <AppText variant="caption" color="inkMuted">
                {t("invitesLinksCount", { n: num(s.links) })}
              </AppText>
              <InviteCountsRow kind={s.kind} counts={s} />
            </Card>
          ))}
        </View>
      )}

      <View style={{ gap: spacing["2"] }}>
        <SectionTitle title={t("invitesLinks")} />
        {data && data.invites.length === 0 && <AppText color="inkMuted">{t("invitesEmpty")}</AppText>}
        {[...live, ...stopped].map((i) => (
          <Card key={i.id} style={{ gap: spacing["2"] }}>
            <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <AppText weight={600} style={{ flex: 1 }}>
                {i.source}
              </AppText>
              <Row gap="1">
                <Badge label={kindLabel(i.kind)} tone="muted" />
                {i.revokedAt && <Badge label={t("invitesRevokedBadge")} tone="bad" />}
              </Row>
            </Row>
            <AppText variant="caption" color="inkMuted">
              {i.fromFactory ? `${t("invitesFromFactory", { factory: i.fromFactory })} · ` : ""}
              {relative(i.createdAt)}
            </AppText>
            <InviteCountsRow kind={i.kind} counts={i.counts} />
            {!i.revokedAt && (
              <>
                <InviteLinkActions code={i.code} message={i.kind === "provider" ? t("inviteProviderTitle") : t("inviteCustomerTitle")} />
                <Button label={t("invitesRevoke")} icon={IconBan} variant="ghost" tone="danger" onPress={() => setRevoke(i)} />
              </>
            )}
          </Card>
        ))}
      </View>

      <ConfirmDialog
        visible={!!revoke}
        title={t("invitesRevokeTitle")}
        body={t("invitesRevokeBody")}
        confirmLabel={t("invitesRevoke")}
        cancelLabel={t("cancelAction")}
        confirmVariant="secondary"
        busy={busy}
        error={failure}
        onCancel={() => setRevoke(null)}
        onConfirm={async () => {
          if (await run(() => authed(`/v1/admin/invites/${revoke!.id}/revoke`, { method: "POST" }), t("invitesRevoked"))) setRevoke(null);
        }}
      />
    </Screen>
  );
}
