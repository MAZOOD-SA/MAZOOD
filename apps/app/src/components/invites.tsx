// روابط الدعوة (القرار ٦٦): بطاقة «ادعُ مزوّدك» في حسابي، وأرقام الرابط، وزر المشاركة.
import { spacing } from "@mazood/brand";
import type { InviteCounts, InviteKind } from "@mazood/shared";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { IconCopy, IconShare } from "./icons";
import { AppText, Button, Card, Row } from "./ui";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n/I18nProvider";
import { copyText, inviteUrl, shareOrCopy } from "@/lib/share";
import { IS_WEB } from "@/api/client";

export type InviteView = {
  id: string;
  code: string;
  kind: InviteKind;
  source: string;
  fromFactory: string | null;
  createdAt: string;
  revokedAt: string | null;
  counts: InviteCounts;
};

/** ثلاث أرقام جنب بعض: انفتح، وسجّل، وبدأ. */
export function InviteCountsRow({ kind, counts }: { kind: InviteKind; counts: InviteCounts }) {
  const { t, num } = useI18n();
  const items = [
    { label: t("inviteCountOpens"), value: counts.opens },
    { label: t("inviteCountSignups"), value: counts.signups },
    { label: t(kind === "provider" ? "inviteCountProviderActive" : "inviteCountCustomerActive"), value: counts.activated },
  ];
  return (
    <Row gap="4" style={{ flexWrap: "wrap" }}>
      {items.map((i) => (
        <View key={i.label} style={{ gap: 2 }}>
          <AppText variant="h2">{num(i.value)}</AppText>
          <AppText variant="caption" color="inkMuted">
            {i.label}
          </AppText>
        </View>
      ))}
    </Row>
  );
}

/** الرابط نفسه، وزر «شارك» (أو «انسخ» في الكمبيوتر)، ورسالة صغيرة بعد الضغط. */
export function InviteLinkActions({ code, message }: { code: string; message: string }) {
  const { t } = useI18n();
  const [note, setNote] = useState<string | null>(null);
  const url = inviteUrl(code);
  return (
    <View style={{ gap: spacing["2"] }}>
      <AppText variant="bodySm" selectable style={{ writingDirection: "ltr", alignSelf: "flex-start" }}>
        {url}
      </AppText>
      <Row style={{ flexWrap: "wrap" }}>
        <Button
          label={t("inviteShare")}
          icon={IconShare}
          variant="primary"
          onPress={async () => {
            const r = await shareOrCopy(url, message);
            // لو فشلت المشاركة والنسخ، الرابط ظاهر فوق ويتحدد وينسخ باليد.
            setNote(r === "copied" ? t("inviteCopied") : null);
          }}
        />
        {IS_WEB && (
          <Button label={t("inviteCopy")} icon={IconCopy} variant="ghost" onPress={async () => setNote((await copyText(url)) ? t("inviteCopied") : null)} />
        )}
      </Row>
      {note && (
        <AppText variant="caption" color="inkMuted">
          {note}
        </AppText>
      )}
    </View>
  );
}

/** «ادعُ مزوّدك» في حسابي (مدير حساب العميل بس): رابط ثابت لهذا العميل وأرقامه. */
export function ProviderInviteCard() {
  const { t } = useI18n();
  const { authed } = useStore();
  const [invite, setInvite] = useState<InviteView | null>(null);
  const load = useCallback(() => {
    authed<{ invite: InviteView }>("/v1/factory/provider-invite")
      .then((r) => setInvite(r.invite))
      .catch(() => setInvite(null));
  }, [authed]);
  useEffect(load, [load]);
  if (!invite) return null;
  return (
    <Card style={{ gap: spacing["3"] }}>
      <AppText weight={700}>{t("providerInviteTitle")}</AppText>
      <AppText variant="bodySm" color="inkMuted">
        {t("providerInviteHint")}
      </AppText>
      <InviteLinkActions code={invite.code} message={t("inviteProviderTitle")} />
      {invite.counts.opens > 0 && <InviteCountsRow kind="provider" counts={invite.counts} />}
    </Card>
  );
}
