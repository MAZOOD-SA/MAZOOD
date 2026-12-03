// صفحة رابط الدعوة /i/<الرمز> (القرار ٦٦). تنفتح بدون دخول.
//  - رابط العميل: وش المنصة بجملتين، وثلاث خطوات، و«سجّل الحين».
//  - رابط المزوّد: مين دعاه (المصنع اللي أرسل الرابط)، وإن التوثيق لازم للكل.
// «سجّل الحين» يودّي للدخول ومعه الرمز، والخادم يربط الحساب الجديد بالرابط وقت التحقق.
import { spacing } from "@mazood/brand";
import { INVITE_CODE_RE, type InviteKind } from "@mazood/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { IconBuildingFactory2, IconShieldCheck, IconTruck } from "@/components/icons";
import { Screen, SkeletonList } from "@/components/layout";
import { LogoMark } from "@/components/Logo";
import { AppText, Button, Card, Notice } from "@/components/ui";
import { useStore } from "@/data/store";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";
import { homeRouteFor } from "@/lib/home-route";

type Opened = { kind: InviteKind; fromFactory: string | null };

export default function InviteScreen() {
  const { t, num } = useI18n();
  const { state, role } = useStore();
  const { code } = useLocalSearchParams<{ code: string }>();
  const [invite, setInvite] = useState<Opened | null | "invalid">(null);

  useEffect(() => {
    if (!code || !INVITE_CODE_RE.test(code)) return setInvite("invalid");
    let alive = true;
    api<{ invite: Opened }>(`/v1/invites/${code}/open`, { method: "POST" })
      .then((r) => alive && setInvite(r.invite))
      .catch(() => alive && setInvite("invalid"));
    return () => {
      alive = false;
    };
  }, [code]);

  const header = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing["3"] }}>
      <LogoMark size={40} />
      <AppText variant="h2">{t("appName")}</AppText>
    </View>
  );

  if (state.signedIn) {
    return (
      <Screen contentStyle={{ paddingTop: spacing["8"], gap: spacing["6"] }}>
        {header}
        <Notice text={t("inviteSignedIn")} />
        <Button label={t("inviteGoHome")} variant="primary" onPress={() => router.replace(homeRouteFor(role))} />
      </Screen>
    );
  }

  if (invite === null) {
    return (
      <Screen contentStyle={{ paddingTop: spacing["8"], gap: spacing["6"] }}>
        {header}
        <SkeletonList rows={2} />
      </Screen>
    );
  }

  if (invite === "invalid") {
    return (
      <Screen contentStyle={{ paddingTop: spacing["8"], gap: spacing["6"] }}>
        {header}
        <AppText variant="h1">{t("inviteInvalidTitle")}</AppText>
        <AppText color="inkMuted">{t("inviteInvalidBody")}</AppText>
        <Button label={t("inviteGoLogin")} variant="primary" onPress={() => router.replace("/login")} />
      </Screen>
    );
  }

  const provider = invite.kind === "provider";
  const steps: StringKey[] = provider
    ? ["inviteProviderStep1", "inviteProviderStep2", "inviteProviderStep3"]
    : ["inviteCustomerStep1", "inviteCustomerStep2", "inviteCustomerStep3"];

  return (
    <Screen contentStyle={{ paddingTop: spacing["8"], gap: spacing["6"] }}>
      {header}
      <View style={{ gap: spacing["2"] }}>
        <AppText variant="h1">{t(provider ? "inviteProviderTitle" : "inviteCustomerTitle")}</AppText>
        {provider && invite.fromFactory && <AppText weight={600}>{t("inviteProviderFrom", { factory: invite.fromFactory })}</AppText>}
        <AppText color="inkMuted">{t(provider ? "inviteProviderBody" : "inviteCustomerBody")}</AppText>
      </View>
      <Card style={{ gap: spacing["3"] }}>
        {steps.map((k, i) => (
          <View key={k} style={{ flexDirection: "row", gap: spacing["3"], alignItems: "center" }}>
            <AppText variant="h2" color="primary">
              {num(i + 1)}
            </AppText>
            <AppText style={{ flex: 1 }}>{t(k)}</AppText>
          </View>
        ))}
      </Card>
      {provider && <Notice icon={IconShieldCheck} text={t("inviteProviderVerifyNote")} />}
      <Button
        label={t("inviteStart")}
        icon={provider ? IconTruck : IconBuildingFactory2}
        variant="accent"
        size="lg"
        full
        onPress={() => router.push({ pathname: "/login", params: { invite: code, ...(provider ? { as: "provider" } : {}) } })}
      />
    </Screen>
  );
}
