// «الطلبات» في اللوحة (المرحلة ٦، القرار ٧٧): خدمة العملاء تدوّر أي طلب لما يتصل عميل.
// البحث برقم الطلب (أول حروفه تكفي) أو اسم العميل، والتصفية بالحالة والقسم والتاريخ. التصدير بنفس التصفية.
import { spacing } from "@mazood/brand";
import { CATEGORY_IDS, type RequestStatus } from "@mazood/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ExportButton } from "@/components/admin";
import { RequestStatusBadge, statusKey } from "@/components/domain";
import { Field } from "@/components/Field";
import { Screen } from "@/components/layout";
import { AppText, Card, Chips, Notice, Row } from "@/components/ui";
import { categoryById, type CategoryId } from "@/data/categories";
import { useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import { isolate } from "@/lib/format";

type Row_ = {
  id: string;
  category: CategoryId;
  title: string;
  status: RequestStatus;
  createdAt: string;
  factoryName: string | null;
  offers: number;
  providerName: string | null;
  priceHalalas: number | null;
};

const STATUSES: RequestStatus[] = [
  "awaiting_offers",
  "pending_approval",
  "accepted",
  "in_progress",
  "delivered",
  "completed",
  "disputed",
  "expired",
  "cancelled",
];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function AdminRequestsScreen() {
  const { t, tl, num, money, relative } = useI18n();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<RequestStatus | "all">("all");
  const [category, setCategory] = useState<CategoryId | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // التصفية تروح للخادم بس لما تكون صحيحة (البحث من حرفين، والتاريخ بصيغته كاملة).
  const params = new URLSearchParams();
  if (q.trim().length >= 2) params.set("q", q.trim());
  if (status !== "all") params.set("status", status);
  if (category !== "all") params.set("category", category);
  if (DAY.test(from)) params.set("from", from);
  if (DAY.test(to)) params.set("to", to);
  const qs = params.toString();
  const { data, error } = useLoad<{ requests: Row_[] }>(`/v1/admin/requests${qs ? `?${qs}` : ""}`);

  return (
    <Screen title={t("navRequestsAdmin")} back>
      {error && <Notice text={t(error)} />}
      <Field label={t("admReqSearch")} value={q} onChangeText={setQ} />
      <Chips
        value={status}
        onChange={setStatus}
        options={[{ value: "all", label: t("admFilterAll") }, ...STATUSES.map((s) => ({ value: s, label: t(statusKey(s)) }))]}
      />
      <Chips
        value={category}
        onChange={setCategory}
        options={[
          { value: "all", label: t("admFilterAll") },
          ...CATEGORY_IDS.map((c) => ({ value: c as CategoryId, label: tl(categoryById(c as CategoryId).name) })),
        ]}
      />
      <Row style={{ flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Field label={t("admReqFrom")} value={from} onChangeText={setFrom} ltr />
        </View>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Field label={t("admReqTo")} value={to} onChangeText={setTo} ltr />
        </View>
      </Row>
      <ExportButton path={`/v1/admin/export/requests${qs ? `?${qs}` : ""}`} />
      <View style={{ gap: spacing["2"] }}>
        {data?.requests.length === 0 && <AppText color="inkMuted">{t("admReqEmpty")}</AppText>}
        {data?.requests.map((r) => (
          <Card key={r.id} onPress={() => router.push({ pathname: "/admin/request/[id]", params: { id: r.id } })} style={{ gap: spacing["1"] }}>
            <Row style={{ justifyContent: "space-between" }}>
              <AppText weight={600} style={{ flex: 1 }} numberOfLines={1}>
                {r.title}
              </AppText>
              <RequestStatusBadge status={r.status} />
            </Row>
            <AppText variant="bodySm" color="inkMuted">
              {tl(categoryById(r.category).name)} · {isolate(r.factoryName ?? "—")} · {t("admReqOffers", { n: num(r.offers) })}
            </AppText>
            {r.providerName && (
              <AppText variant="bodySm" color="inkMuted">
                {t("admReqProvider")}: {isolate(r.providerName)}
                {r.priceHalalas !== null ? ` · ${money(r.priceHalalas)}` : ""}
              </AppText>
            )}
            <AppText variant="caption" color="inkMuted">
              #{r.id.slice(0, 8)} · {relative(r.createdAt)}
            </AppText>
          </Card>
        ))}
      </View>
    </Screen>
  );
}
