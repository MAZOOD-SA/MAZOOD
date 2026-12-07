// «شهادات تفتح لك طلبات أكثر» (القرار ٧٤): مستندات اختيارية ما تأثر على التوثيق،
// وبعض العملاء يشترطونها، والطلب ما يوصل المزوّد إلا لو شهادته موثّقة وسارية.
import { router } from "expo-router";
import { View } from "react-native";
import { DocSlotCard, slotState } from "@/components/DocSlotCard";
import { IconUpload } from "@/components/icons";
import { SectionTitle } from "@/components/layout";
import { AppText, Button } from "@/components/ui";
import type { ProviderView } from "@/data/provider-types";
import { useI18n } from "@/i18n/I18nProvider";

export function OptionalDocsSection({ provider }: { provider: ProviderView }) {
  const { t } = useI18n();
  const slots = provider.optionalDocuments ?? [];
  if (slots.length === 0) return null;
  return (
    <>
      <SectionTitle title={t("optionalDocsTitle")} />
      <AppText variant="bodySm" color="inkMuted">
        {t("optionalDocsHint")}
      </AppText>
      {slots.map((slot) => {
        const s = slotState(slot);
        const label = s.key === "missing" ? t("uploadDoc") : s.key === "approved" ? t("renewDoc") : t("reuploadDoc");
        return (
          <DocSlotCard key={slot.docType} slot={slot} optional>
            {provider.status !== "suspended" && s.key !== "pending" && (
              <View>
                <Button
                  label={label}
                  icon={IconUpload}
                  variant="ghost"
                  onPress={() => router.push({ pathname: "/provider/upload", params: { docType: slot.docType } })}
                />
              </View>
            )}
          </DocSlotCard>
        );
      })}
    </>
  );
}
