// صفحة الهبوط (المرحلة أ في docs/plans/roadmap.md): أول شي يشوفه الزائر في الموقع قبل الدخول.
// الهدف: يفهم المنصة في ثواني، ويضغط «اطلب عرض». زر كهرماني واحد بس في الصفحة (قاعدة الهوية ٣).
// مكان الفيديو الرئيسي مؤقت لين تجهز مواد Higgsfield (القرار ٦١): بدون شعار داخل الفيديو،
// ومضغوط، ويحترم «تقليل الحركة». كل الألوان من useTheme() والمسافات من @mazood/brand.
import { radius, spacing } from "@mazood/brand";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Grid, useContentFrame } from "@/components/layout";
import { LogoMark } from "@/components/Logo";
import { AppText, Button, Card, VerifiedBadge } from "@/components/ui";
import {
  IconBuildingFactory2,
  IconClipboardList,
  IconFileInvoice,
  IconPhoto,
  IconRosetteDiscountCheck,
  IconShieldCheck,
  IconTruck,
} from "@/components/icons";
import { CATEGORIES, type IconComponent } from "@/data/categories";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";
import { useLayout } from "@/lib/layout";
import { useTheme } from "@/theme/ThemeProvider";

export default function Welcome() {
  const { t, tl, num, locale, setLocale } = useI18n();
  const { colors } = useTheme();
  const { size } = useLayout();
  const frame = useContentFrame("page");
  const wide = size === "desktop";
  const toLogin = () => router.push("/login");

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.surface }} contentContainerStyle={{ paddingBottom: spacing["8"] }}>
      {/* الشريط العلوي: الشعار، وتبديل اللغة، والدخول. */}
      <View style={[frame, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing["4"] }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing["2"] }}>
          <LogoMark size={32} />
          <AppText variant="h2">{t("appName")}</AppText>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing["2"] }}>
          <Button
            label={t("langToggle")}
            variant="ghost"
            accessibilityLabel={t("langToggleLabel")}
            onPress={() => setLocale(locale === "ar" ? "en" : "ar")}
          />
          <Button label={t("landingSignIn")} variant="secondary" onPress={toLogin} />
        </View>
      </View>

      {/* الرأس: العنوان والزر الأهم، ومكان الفيديو. في الكمبيوتر جنب بعض، وفي الجوال تحت بعض. */}
      <View style={{ backgroundColor: colors.heroSurface }}>
        <View
          style={[
            frame,
            {
              paddingVertical: wide ? spacing["8"] : spacing["6"],
              gap: spacing["6"],
              flexDirection: wide ? "row" : "column",
              alignItems: wide ? "center" : "stretch",
            },
          ]}
        >
          <View style={{ flex: wide ? 1 : undefined, gap: spacing["4"] }}>
            <AppText variant="label" color="inkMuted" weight={600}>
              {t("landingEyebrow")}
            </AppText>
            <AppText variant={wide ? "display" : "h1"} accessibilityRole="header">
              {t("landingTitle")}
            </AppText>
            <AppText color="inkMuted">{t("landingSubtitle")}</AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing["3"], marginTop: spacing["2"] }}>
              <Button label={t("landingCta")} variant="accent" icon={IconClipboardList} onPress={toLogin} />
              <Button
                label={t("landingProviderCta")}
                variant="secondary"
                icon={IconTruck}
                onPress={() => router.push({ pathname: "/login", params: { as: "provider" } })}
              />
            </View>
          </View>
          <HeroMedia label={t("landingHeroMediaLabel")} />
        </View>
      </View>

      {/* كيف تشتغل: ٣ خطوات. */}
      <Section title={t("landingStepsTitle")}>
        <Grid minItemWidth={240} max={3}>
          {([1, 2, 3] as const).map((n) => (
            <Card key={n} style={{ gap: spacing["2"] }}>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: radius.full,
                  backgroundColor: colors.accentSoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <AppText variant="label" weight={700} color="onAccentSoft">
                  {num(n)}
                </AppText>
              </View>
              <AppText variant="h2">{t(`landingStep${n}Title` as StringKey)}</AppText>
              <AppText variant="bodySm" color="inkMuted">
                {t(`landingStep${n}Body` as StringKey)}
              </AppText>
            </Card>
          ))}
        </Grid>
      </Section>

      {/* الأقسام السبعة، بأيقوناتها الثابتة من BRAND.md. */}
      <Section title={t("landingCategoriesTitle")}>
        <Grid minItemWidth={220} max={4}>
          {CATEGORIES.map((c) => (
            <Card key={c.id} onPress={toLogin} style={{ flexDirection: "row", alignItems: "center", gap: spacing["3"] }}>
              <CategoryIcon category={c} size={28} />
              <View style={{ flex: 1, gap: spacing["1"] }}>
                <AppText variant="label" weight={600}>
                  {tl(c.name)}
                </AppText>
                <AppText variant="caption" color="inkMuted" numberOfLines={1}>
                  {tl(c.hint)}
                </AppText>
              </View>
            </Card>
          ))}
        </Grid>
      </Section>

      {/* الثقة: التوثيق، والفاتورة الموحدة، والسوق. */}
      <Section title={t("landingTrustTitle")}>
        <Grid minItemWidth={260} max={3}>
          <TrustCard icon={IconRosetteDiscountCheck} title={t("landingTrustVerifiedTitle")} body={t("landingTrustVerifiedBody")} badge={<VerifiedBadge />} />
          <TrustCard icon={IconFileInvoice} title={t("landingTrustInvoiceTitle")} body={t("landingTrustInvoiceBody")} />
          <TrustCard icon={IconBuildingFactory2} title={t("landingTrustMarketTitle")} body={t("landingTrustMarketBody")} />
        </Grid>
      </Section>

      {/* الدعوة الأخيرة: زر أساسي (مو كهرماني) عشان يبقى الكهرماني واحد في الصفحة. */}
      <View style={[frame, { marginTop: spacing["8"] }]}>
        <Card style={{ alignItems: "center", gap: spacing["3"], paddingVertical: spacing["6"] }}>
          <IconShieldCheck size={32} color={colors.primary} />
          <AppText variant="h1" align="center">
            {t("landingFinalTitle")}
          </AppText>
          <AppText color="inkMuted" align="center">
            {t("landingFinalBody")}
          </AppText>
          <Button label={t("landingSignIn")} variant="primary" onPress={toLogin} />
        </Card>
        <AppText variant="caption" color="inkMuted" align="center" style={{ marginTop: spacing["6"] }}>
          {t("landingFooter")}
        </AppText>
      </View>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const frame = useContentFrame("page");
  return (
    <View style={[frame, { marginTop: spacing["8"], gap: spacing["4"] }]}>
      <AppText variant="h1" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

function TrustCard({ icon: Icon, title, body, badge }: { icon: IconComponent; title: string; body: string; badge?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: spacing["2"] }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Icon size={28} color={colors.primary} />
        {badge}
      </View>
      <AppText variant="h2">{title}</AppText>
      <AppText variant="bodySm" color="inkMuted">
        {body}
      </AppText>
    </Card>
  );
}

/**
 * مكان الفيديو الرئيسي (مؤقت). لما تجهز مواد Higgsfield ينحط هنا فيديو قصير صامت يتكرر،
 * مع صورة ثابتة بداله إذا المستخدم مفعّل «تقليل الحركة» (useReducedMotion في lib/motion).
 */
function HeroMedia({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={label}
      style={{
        flex: 1,
        aspectRatio: 16 / 10,
        minHeight: 200,
        borderRadius: radius.lg,
        backgroundColor: colors.surfaceAlt,
        borderWidth: 1,
        borderColor: colors.line,
        alignItems: "center",
        justifyContent: "center",
        gap: spacing["2"],
      }}
    >
      <IconPhoto size={40} color={colors.inkMuted} />
      <AppText variant="caption" color="inkMuted">
        {label}
      </AppText>
    </View>
  );
}
