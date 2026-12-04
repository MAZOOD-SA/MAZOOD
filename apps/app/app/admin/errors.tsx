// الأخطاء (القرار ٧٣): أخطاء ما توقعناها في الخادم والمهام التلقائية والشاشات، مجمّعة حسب نوعها.
// للمالك والمدير العام (صلاحية errors.view). الهدف: يعرفون إن فيه خلل قبل ما يشتكي أحد، ويرسلون
// للمبرمج التفاصيل كاملة. والعميل اللي يتصل ومعه «الرقم المرجعي» يلقون خطأه بالبحث.
// النصوص هنا منظّفة من الجوالات والرموز وأرقام الهويات في الخادم (apps/api/src/error-log.ts).
import { spacing } from "@mazood/brand";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { Field } from "@/components/Field";
import { Screen } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, Row, type BadgeTone } from "@/components/ui";
import { useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";

type ErrorGroup = {
  fingerprint: string;
  source: "server" | "job" | "client";
  name: string;
  message: string;
  stack: string | null;
  route: string | null;
  lastRef: string | null;
  count: number;
  users: number;
  firstSeen: string;
  lastSeen: string;
};

const SOURCE: Record<ErrorGroup["source"], { label: StringKey; tone: BadgeTone }> = {
  server: { label: "errorsSourceServer", tone: "bad" },
  job: { label: "errorsSourceJob", tone: "action" },
  client: { label: "errorsSourceClient", tone: "muted" },
};

type Days = "1" | "7" | "30";

export default function ErrorsScreen() {
  const { t, digits, relative } = useI18n();
  const [days, setDays] = useState<Days>("7");
  const [refInput, setRefInput] = useState("");
  const [ref, setRef] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // بالرقم المرجعي ندوّر في ٩٠ يوم كاملة: العميل ممكن يتصل بعد أسابيع.
  const path = ref ? `/v1/admin/errors?days=90&ref=${encodeURIComponent(ref)}` : `/v1/admin/errors?days=${days}`;
  const { data, error } = useLoad<{ groups: ErrorGroup[] }>(path);

  const search = () => {
    const cleaned = refInput.trim().toUpperCase();
    setRef(cleaned.length > 0 ? cleaned : null);
  };

  return (
    <Screen title={t("navErrors")} back width="page">
      <ActionNotices error={error ? t(error) : null} />
      <AppText variant="bodySm" color="inkMuted">
        {t("errorsHint")}
      </AppText>

      <View style={{ gap: spacing["2"] }}>
        <Field
          label={t("errorsRefPlaceholder")}
          value={refInput}
          onChangeText={setRefInput}
          onSubmitEditing={search}
          autoCapitalize="characters"
          autoCorrect={false}
          ltr
        />
        <Row style={{ gap: spacing["2"], flexWrap: "wrap" }}>
          <Button label={t("errorsSearch")} variant="secondary" onPress={search} />
          {ref && (
            <Button
              label={t("errorsClear")}
              variant="ghost"
              onPress={() => {
                setRef(null);
                setRefInput("");
              }}
            />
          )}
        </Row>
      </View>

      {!ref && (
        <Chips<Days>
          value={days}
          onChange={setDays}
          options={[
            { value: "1", label: t("errorsDays1") },
            { value: "7", label: t("errorsDays7") },
            { value: "30", label: t("errorsDays30") },
          ]}
        />
      )}

      {data && data.groups.length === 0 && <AppText color="inkMuted">{t("errorsEmpty")}</AppText>}

      <View style={{ gap: spacing["2"] }}>
        {data?.groups.map((g) => {
          const source = SOURCE[g.source];
          const expanded = open === g.fingerprint;
          return (
            <Card key={g.fingerprint} style={{ gap: spacing["2"] }}>
              <Row style={{ justifyContent: "space-between", flexWrap: "wrap", gap: spacing["2"] }}>
                <Badge label={t(source.label)} tone={source.tone} />
                <AppText variant="caption" color="inkMuted">
                  {t("errorsCount", { n: digits(String(g.count)) })} · {t("errorsUsers", { n: digits(String(g.users)) })}
                </AppText>
              </Row>
              <AppText weight={600} selectable style={{ writingDirection: "ltr", textAlign: "left" }} numberOfLines={expanded ? undefined : 2}>
                {g.name}: {g.message}
              </AppText>
              {g.route && (
                <AppText variant="caption" color="inkMuted" selectable style={{ writingDirection: "ltr", textAlign: "left" }}>
                  {g.route}
                </AppText>
              )}
              <AppText variant="caption" color="inkMuted">
                {t("errorsLast", { when: relative(g.lastSeen) })} · {t("errorsFirst", { when: relative(g.firstSeen) })}
              </AppText>
              {expanded && (
                <View style={{ gap: spacing["1"] }}>
                  {g.lastRef && (
                    <AppText variant="caption" selectable>
                      {t("errorRef", { ref: g.lastRef })}
                    </AppText>
                  )}
                  {g.stack && (
                    <AppText variant="caption" color="inkMuted" selectable style={{ writingDirection: "ltr", textAlign: "left" }}>
                      {g.stack}
                    </AppText>
                  )}
                </View>
              )}
              <Button
                label={t(expanded ? "errorsHideDetails" : "errorsShowDetails")}
                variant="ghost"
                onPress={() => setOpen(expanded ? null : g.fingerprint)}
              />
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
