// الطلبات اللي تنتظر أول عرض (القرار ٦٩، docs/plans/launch-readiness.md البند ج٤).
// وعد الموجة ١: «لو ما وصلك عرض خلال ساعتين في وقت الدوام، نتصل فيك بأنفسنا».
// كل طلب هنا: عدّت عليه مدة الدوام بدون أي عرض. الموظف يفتح العميل (أرقام أعضائه هناك) ويتصل،
// ويدوّر مزوّد ويدخّله المنصة. الطلب يطلع من القائمة أول ما يوصله عرض.
import { spacing } from "@mazood/brand";
import { router } from "expo-router";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { Screen } from "@/components/layout";
import { AppText, Button, Card, Row } from "@/components/ui";
import { categoryById, type CategoryId } from "@/data/categories";
import { useCan, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";

type Late = {
  id: string;
  category: CategoryId;
  typeId: string;
  details: string;
  factoryId: string;
  factoryName: string | null;
  createdAt: string;
  lateSince: string;
};

export default function LateRequestsScreen() {
  const { t, tl, relative } = useI18n();
  const canOpenCustomer = useCan()("customers.view");
  const { data, error } = useLoad<{ requests: Late[] }>("/v1/admin/late-requests");

  return (
    <Screen title={t("navLate")} back width="page">
      <ActionNotices error={error ? t(error) : null} />
      <AppText variant="bodySm" color="inkMuted">
        {t("lateHint")}
      </AppText>
      {data && data.requests.length === 0 && <AppText color="inkMuted">{t("lateEmpty")}</AppText>}
      <View style={{ gap: spacing["2"] }}>
        {data?.requests.map((r) => {
          const cat = categoryById(r.category);
          const type = cat.types.find((x) => x.id === r.typeId);
          return (
            <Card key={r.id} style={{ gap: spacing["2"] }}>
              <Row style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <AppText weight={600} style={{ flex: 1 }}>
                  {type ? tl(type.name) : tl(cat.name)}
                </AppText>
                <AppText variant="caption" color="inkMuted">
                  {relative(r.createdAt)}
                </AppText>
              </Row>
              <AppText variant="bodySm" numberOfLines={2}>
                {r.details}
              </AppText>
              <AppText variant="caption" color="inkMuted">
                {t("lateCustomer", { name: r.factoryName ?? "—" })} · {t("lateSince", { when: relative(r.lateSince) })}
              </AppText>
              {canOpenCustomer && <Button label={t("lateOpenCustomer")} variant="secondary" onPress={() => router.push(`/admin/customer/${r.factoryId}`)} />}
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
