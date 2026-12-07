// «ما فيه مزوّد يغطي» (القرار ٧٤): الطلب انرفع باشتراطات ما يغطيها أي مزوّد موثّق الحين.
// الخادم هو اللي يقرر (uncovered)، والبطاقة تختفي لو رجع مزوّد يغطيها.
import { spacing } from "@mazood/brand";
import { IconAlertTriangle } from "@/components/icons";
import { AppText, Card, Row } from "@/components/ui";
import { REQUIREMENT_LABELS } from "@/data/labels";
import { useI18n } from "@/i18n/I18nProvider";
import { useTheme } from "@/theme/ThemeProvider";

/** أسماء الاشتراطات بنص واحد: «سطحة · تأمين على الحمولة». */
export function useRequirementsText(ids: string[] | undefined): string {
  const { tl } = useI18n();
  return (ids ?? []).map((id) => (REQUIREMENT_LABELS[id] ? tl(REQUIREMENT_LABELS[id]) : id)).join(" · ");
}

export function UncoveredCard({ requirements }: { requirements?: string[] }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const names = useRequirementsText(requirements);
  return (
    <Card style={{ gap: spacing["2"] }}>
      <Row gap="2" style={{ alignItems: "center" }}>
        <IconAlertTriangle size={20} color={colors.ink} strokeWidth={2} />
        <AppText weight={700} style={{ flex: 1 }}>
          {t("reqUncoveredTitle")}
        </AppText>
      </Row>
      <AppText variant="bodySm" color="inkMuted">
        {t("reqUncoveredBody")}
      </AppText>
      {!!names && (
        <AppText variant="caption" color="inkMuted">
          {t("reqLabel")}: {names}
        </AppText>
      )}
    </Card>
  );
}
