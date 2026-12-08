// «قرارات المالك» (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم ب وج):
// التقرير الأسبوعي وإيميله، وتصدير كل البيانات، ونقل الملكية. للمالك بس، والخادم يفحص الصلاحية في كل طلب.
// وأي موظف يُنقل له الملك يفتح نفس الصفحة عشان يأكّد الاستلام (الجزء «ينتظر تأكيدك»).
// العمليات الحساسة (التصدير، والنقل، والاستلام) تحتاج رمز تحقق جديد على الجوال، حتى لو الموظف داخل.
import { spacing } from "@mazood/brand";
import type { WeeklyReportSettings } from "@mazood/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, Platform } from "react-native";
import { API_URL } from "@/api/client";
import { ActionNotices } from "@/components/admin";
import { Field } from "@/components/Field";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, Notice, Row } from "@/components/ui";
import { useStore } from "@/data/store";
import { useAction, useCan, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";

type Transfer = {
  id: string;
  toName: string | null;
  fromName: string | null;
  oldOwnerAfter: "general_manager" | "inactive";
  createdAt: string;
  confirmableAt: string;
  expiresAt: string;
  canAccept?: boolean;
};
type Control = {
  email: { email: string | null; verified: boolean; sendingReady: boolean };
  weeklyReport: { settings: WeeklyReportSettings; last: { weekStart: string; createdAt: string; emailed: boolean } | null };
  exports: { ready: boolean; last: { createdAt: string; expiresAt: string; downloaded: boolean; purged: boolean } | null };
  transfer: Transfer | null;
};

const WEEKDAYS: StringKey[] = ["day0", "day1", "day2", "day3", "day4", "day5", "day6"];

/** رمز تحقق جديد: زر يرسله لجوال الموظف، وخانة يكتبه فيها. */
function StepUpCode({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const { authed } = useStore();
  const { busy, failure, done, run } = useAction();
  return (
    <>
      <Button
        label={t("stepUpSend")}
        variant="secondary"
        disabled={busy}
        onPress={() => run(() => authed("/v1/admin/step-up", { method: "POST" }), t("stepUpSent"))}
      />
      <ActionNotices failure={failure} done={done} />
      <Field label={t("stepUpCode")} value={value} onChangeText={(v) => onChange(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" ltr />
    </>
  );
}

export default function OwnerControl() {
  const { t, num, date, relative } = useI18n();
  const { authed } = useStore();
  const allowed = useCan();
  const isOwner = allowed("owner.dashboard");
  const { data, error, reload } = useLoad<Control>(isOwner ? "/v1/admin/owner/control" : null);
  const incoming = useLoad<{ transfer: Transfer | null }>("/v1/admin/owner/transfer/incoming");
  const reloadAll = async () => {
    await reload();
    await incoming.reload();
  };
  const { busy, failure, done, run } = useAction(reloadAll);

  const [email, setEmail] = useState<string | null>(null);
  const [exportCode, setExportCode] = useState("");
  const [download, setDownload] = useState<{ path: string; expiresAt: string } | null>(null);
  const [phone, setPhone] = useState("");
  const [after, setAfter] = useState<"general_manager" | "inactive">("general_manager");
  const [transferCode, setTransferCode] = useState("");
  const [acceptCode, setAcceptCode] = useState("");

  const saveReport = (value: WeeklyReportSettings) =>
    run(() => authed("/v1/admin/settings/weeklyReport", { method: "PUT", body: { value } }), t("settingSaved"));

  const openDownload = (path: string) => {
    const url = `${API_URL ?? ""}${path}`;
    if (Platform.OS === "web") window.open(url, "_blank", "noopener");
    else void Linking.openURL(url);
  };

  const inc = incoming.data?.transfer;
  const w = data?.weeklyReport.settings;

  return (
    <Screen title={t("navOwnerControl")}>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />

      {/* للمالك الجديد: طلب نقل ينتظر تأكيده. */}
      {inc && (
        <>
          <SectionTitle title={t("transferIncomingTitle")} />
          <Card style={{ gap: spacing["2"] }}>
            <AppText>{t("transferIncoming", { name: inc.fromName ?? t("transferOwner") })}</AppText>
            {inc.canAccept ? (
              <>
                <StepUpCode value={acceptCode} onChange={setAcceptCode} />
                <Button
                  label={t("transferAccept")}
                  disabled={busy || acceptCode.length !== 6}
                  onPress={() =>
                    run(() => authed("/v1/admin/owner/transfer/accept", { method: "POST", body: { code: acceptCode } }), t("transferAccepted")).then(
                      (ok) => ok && router.replace("/admin/owner"),
                    )
                  }
                />
              </>
            ) : (
              <Notice text={t("transferWaitUntil", { when: date(inc.confirmableAt) })} />
            )}
          </Card>
        </>
      )}
      {!isOwner && !inc && incoming.data && <Notice text={t("ownerOnlyPage")} />}

      {data && w && (
        <>
          {/* التقرير الأسبوعي */}
          <SectionTitle title={t("reportTitle")} />
          <Card style={{ gap: spacing["2"] }}>
            <AppText color="inkMuted">{t("reportHint")}</AppText>
            <Chips
              options={[
                { value: "on", label: t("reportOn") },
                { value: "off", label: t("reportOff") },
              ]}
              value={w.enabled ? "on" : "off"}
              onChange={(v) => saveReport({ ...w, enabled: v === "on" })}
            />
            <Chips
              options={WEEKDAYS.map((k, i) => ({ value: String(i), label: t(k) }))}
              value={String(w.weekday)}
              onChange={(v) => saveReport({ ...w, weekday: Number(v) })}
              scroll
            />
            <Chips
              options={[6, 7, 8, 9, 10, 12, 18, 20].map((h) => ({ value: String(h), label: t("reportHour", { h: num(h) }) }))}
              value={String(w.hour)}
              onChange={(v) => saveReport({ ...w, hour: Number(v) })}
              scroll
            />
            {data.weeklyReport.last && (
              <AppText variant="caption" color="inkMuted">
                {t("reportLast", { when: relative(data.weeklyReport.last.createdAt) })}
              </AppText>
            )}
            <Button
              label={t("reportSendNow")}
              variant="secondary"
              disabled={busy}
              onPress={() =>
                run(
                  () => authed<{ emailed: boolean }>("/v1/admin/owner/weekly-report/send", { method: "POST" }),
                  (r) => t(r.emailed ? "reportSentEmail" : "reportSentApp"),
                )
              }
            />
          </Card>
          <Card style={{ gap: spacing["2"] }}>
            <Row style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
              <AppText variant="label">{t("reportEmail")}</AppText>
              {data.email.email && <Badge label={t(data.email.verified ? "emailVerified" : "emailUnverified")} tone={data.email.verified ? "ok" : "action"} />}
            </Row>
            {!data.email.sendingReady && <Notice text={t("emailNotReady")} />}
            <Field
              label={t("reportEmail")}
              value={email ?? data.email.email ?? ""}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              ltr
            />
            <Button
              label={t("emailSave")}
              variant="secondary"
              disabled={busy || !(email ?? "").trim()}
              onPress={() =>
                run(
                  () => authed<{ verificationSent: boolean }>("/v1/admin/owner/email", { method: "PUT", body: { email: email!.trim() } }),
                  (r) => t(r.verificationSent ? "emailCheckInbox" : "settingSaved"),
                )
              }
            />
          </Card>

          {/* تصدير كل البيانات */}
          <SectionTitle title={t("exportTitle")} />
          <Card style={{ gap: spacing["2"] }}>
            <AppText color="inkMuted">{t("exportHint")}</AppText>
            {!data.exports.ready ? (
              <Notice text={t("exportNotReady")} />
            ) : (
              <>
                {data.exports.last && (
                  <AppText variant="caption" color="inkMuted">
                    {t("exportLast", { when: relative(data.exports.last.createdAt) })}
                  </AppText>
                )}
                <StepUpCode value={exportCode} onChange={setExportCode} />
                <Button
                  label={t("exportRun")}
                  variant="secondary"
                  disabled={busy || exportCode.length !== 6}
                  onPress={() =>
                    run(async () => {
                      const r = await authed<{ export: { downloadPath: string; expiresAt: string } }>("/v1/admin/owner/exports", {
                        method: "POST",
                        body: { code: exportCode },
                      });
                      setDownload({ path: r.export.downloadPath, expiresAt: r.export.expiresAt });
                      setExportCode("");
                    }, t("exportReady"))
                  }
                />
                {download && (
                  <>
                    <Button label={t("exportDownload")} onPress={() => openDownload(download.path)} />
                    <AppText variant="caption" color="inkMuted">
                      {t("exportLinkUntil", { when: relative(download.expiresAt) })}
                    </AppText>
                  </>
                )}
              </>
            )}
          </Card>

          {/* نقل الملكية */}
          <SectionTitle title={t("transferTitle")} />
          <Card style={{ gap: spacing["2"] }}>
            {data.transfer ? (
              <>
                <AppText weight={700}>{t("transferPendingTo", { name: data.transfer.toName ?? t("transferStaff") })}</AppText>
                <AppText>{t("transferPendingHint", { when: date(data.transfer.confirmableAt) })}</AppText>
                <AppText variant="caption" color="inkMuted">
                  {t(data.transfer.oldOwnerAfter === "general_manager" ? "transferAfterGm" : "transferAfterInactive")}
                </AppText>
                <Button
                  label={t("transferCancel")}
                  variant="secondary"
                  tone="danger"
                  disabled={busy}
                  onPress={() => run(() => authed("/v1/admin/owner/transfer/cancel", { method: "POST" }), t("transferCancelled"))}
                />
              </>
            ) : (
              <>
                <AppText color="inkMuted">{t("transferHint")}</AppText>
                <Field label={t("transferPhone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" ltr />
                <AppText variant="label">{t("transferAfterQuestion")}</AppText>
                <Chips
                  options={[
                    { value: "general_manager", label: t("transferAfterGm") },
                    { value: "inactive", label: t("transferAfterInactive") },
                  ]}
                  value={after}
                  onChange={setAfter}
                />
                <StepUpCode value={transferCode} onChange={setTransferCode} />
                <Button
                  label={t("transferStart")}
                  variant="secondary"
                  tone="danger"
                  disabled={busy || transferCode.length !== 6 || phone.trim().length < 9}
                  onPress={() =>
                    run(
                      () =>
                        authed("/v1/admin/owner/transfer", { method: "POST", body: { newOwnerPhone: phone.trim(), oldOwnerAfter: after, code: transferCode } }),
                      t("transferStarted"),
                    ).then((ok) => ok && setTransferCode(""))
                  }
                />
              </>
            )}
          </Card>
        </>
      )}
      {isOwner && !data && !error && <Notice text={t("loading")} />}
    </Screen>
  );
}
