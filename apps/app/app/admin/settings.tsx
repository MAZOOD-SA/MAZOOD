// إعدادات المنصة من اللوحة (settings.manage): كل قسم يتحفظ لحاله، والخادم يتحقق من القيمة ويسجّل التعديل (من كم لكم).
// العمولة قرار المالك بس (CLAUDE.md): الحقل يظهر للكل، ويتعدّل بس لو الخادم قال canEditCommission، والخادم يرفض غيره.
// رسوم الإلغاء من هنا (القرار ٥٩): المالك بس يغيّرها، مثل العمولة. الشاشة تعرض الأساسي بس (مبلغ ونسبة لكل حالة)،
// والحد الأدنى والأعلى يبقون مثل ما هم محفوظين (الشرح الكامل في packages/shared/src/cancellation.ts).
import { spacing } from "@mazood/brand";
import type { Settings } from "@mazood/shared";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { Field } from "@/components/Field";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Button, Card, Chips } from "@/components/ui";
import { CATEGORIES } from "@/data/categories";
import { useStore } from "@/data/store";
import { useAction, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";

type Editable = Omit<Settings, "rolePermissions">;
/** آخر اقتراح عمولة من المدير العام وحالته (القرار ٧٨). للمالك: null، هو يغيّرها مباشرة. */
type Proposal = { status: "pending" | "approved" | "rejected"; payload: { toBps: number }; decisionNote: string | null } | null;
type SmsEvent = Editable["smsEvents"][number];
type Buyer = Editable["market"]["buyerKinds"][number];

const SMS: { value: SmsEvent; label: StringKey }[] = [
  { value: "first_offer", label: "smsFirstOffer" },
  { value: "offer_accepted", label: "smsAccepted" },
  { value: "cancellation_requested", label: "smsCancellation" },
];

const int = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);
/** «١٢٫٥» ← ١٢٥٠: ريال لهللة، أو ٪ لنقطة أساس. رقمين بعد الفاصلة بالكثير، والصفر مسموح. */
const hundredths = (s: string) => (/^\d+([.,]\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s.trim().replace(",", ".")) * 100) : NaN);
const fromHundredths = (n: number) => String(n / 100);

/** اختيار متعدد بنفس شكل Chips: الضغط يضيف أو يشيل. */
function MultiChips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <View style={{ gap: spacing["2"] }}>
      {options.map((o) => (
        <Chips
          key={o.value}
          value={value.includes(o.value) ? o.value : null}
          onChange={() => onChange(value.includes(o.value) ? value.filter((x) => x !== o.value) : [...value, o.value])}
          options={[o]}
        />
      ))}
    </View>
  );
}

export default function SettingsScreen() {
  const { t, tl } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<{ settings: Editable; canEditCommission: boolean; commissionProposal: Proposal }>("/v1/admin/settings");
  const { busy, failure, done, run } = useAction(reload);
  const [form, setForm] = useState<Record<string, string>>({});
  const [sms, setSms] = useState<SmsEvent[]>([]);
  const [openCats, setOpenCats] = useState<Editable["openCategories"]>([]);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [identity, setIdentity] = useState<"on" | "off">("off");
  const [commitOn, setCommitOn] = useState<"on" | "off">("on");
  const s = data?.settings;

  // نعبّي الحقول من القيم المحفوظة كل ما رجعت من الخادم.
  useEffect(() => {
    if (!s) return;
    setForm({
      offerValidityHours: String(s.offerValidityHours),
      requestOpenDays: String(s.requestOpenDays),
      maxOffersPerRequest: String(s.maxOffersPerRequest),
      directRequestMinutes: String(s.directRequestMinutes),
      firstOfferAlertMinutes: String(s.firstOfferAlertMinutes),
      ticketResponseMinutes: String(s.ticketResponseMinutes),
      workStartHour: String(s.workStartHour),
      workEndHour: String(s.workEndHour),
      autoConfirmHours: String(s.autoConfirmHours),
      trialDays: String(s.market.trialDays),
      publicMinProducts: String(s.market.publicMinProducts),
      expiryWarningDays: String(s.market.expiryWarningDays),
      commissionPct: String(s.market.commissionBps / 100),
      windowMonths: String(s.commitment.windowMonths),
      cGrace: String(s.cancellation.graceMinutesAfterAccept),
      cResponse: String(s.cancellation.responseHours),
      cBeforeFixed: fromHundredths(s.cancellation.factory.afterAccept.fixedHalalas),
      cBeforePct: fromHundredths(s.cancellation.factory.afterAccept.percentBps),
      cAfterFixed: fromHundredths(s.cancellation.factory.afterStart.fixedHalalas),
      cAfterPct: fromHundredths(s.cancellation.factory.afterStart.percentBps),
      cToProvider: fromHundredths(s.cancellation.providerShareBps),
      cProvFixed: fromHundredths(s.cancellation.provider.afterAccept.fixedHalalas),
      cProvPct: fromHundredths(s.cancellation.provider.afterAccept.percentBps),
      cToCustomer: fromHundredths(s.cancellation.provider.toFactoryBps),
      minOrders: String(s.commitment.minOrders),
      hMinOffers: String(s.healthAlerts.minOffersPerRequest),
      hMaxFirst: String(s.healthAlerts.maxMinutesToFirstOffer),
      hMaxCancel: String(s.healthAlerts.maxCancelRatePct),
      refundApproval: fromHundredths(s.refundApprovalHalalas),
      proposePct: "",
      proposeReason: "",
    });
    setSms(s.smsEvents);
    setOpenCats(s.openCategories);
    setBuyers(s.market.buyerKinds);
    setIdentity(s.individualRequiresVerifiedIdentity ? "on" : "off");
    setCommitOn(s.commitment.enabled ? "on" : "off");
  }, [s]);

  const f = (k: string) => form[k] ?? "";
  const setF = (k: string) => (v: string) => setForm((m) => ({ ...m, [k]: v }));
  const save = (key: keyof Editable, value: unknown) => run(() => authed(`/v1/admin/settings/${key}`, { method: "PUT", body: { value } }), t("settingSaved"));
  const onOff = [
    { value: "on" as const, label: t("on") },
    { value: "off" as const, label: t("off") },
  ];

  /** حقل رقم مع زر حفظ لإعداد رقمي واحد. (دالة مو مكوّن، عشان الحقل ما يفقد التركيز مع كل حرف.) */
  const numberSetting = (
    k:
      | "offerValidityHours"
      | "requestOpenDays"
      | "maxOffersPerRequest"
      | "autoConfirmHours"
      | "directRequestMinutes"
      | "firstOfferAlertMinutes"
      | "ticketResponseMinutes"
      | "workStartHour"
      | "workEndHour",
    label: StringKey,
  ) => (
    <View key={k} style={{ gap: spacing["1"] }}>
      <Field label={t(label)} value={f(k)} onChangeText={setF(k)} keyboardType="number-pad" maxLength={4} ltr />
      <Button
        label={t("saveSetting")}
        variant="secondary"
        disabled={busy || !Number.isInteger(int(f(k))) || int(f(k)) === s?.[k]}
        onPress={() => save(k, int(f(k)))}
      />
    </View>
  );

  // رسوم الإلغاء: الحقول بالريال والنسبة، والخادم يتحقق من الحدود (النسبة ما تتعدّى ١٠٠٪).
  const cancelFields = ["cBeforeFixed", "cBeforePct", "cAfterFixed", "cAfterPct", "cToProvider", "cProvFixed", "cProvPct", "cToCustomer"];
  const cancelValid =
    cancelFields.every((k) => Number.isInteger(hundredths(f(k)))) && Number.isInteger(int(f("cGrace"))) && Number.isInteger(int(f("cResponse")));
  const canEditFees = !!data?.canEditCommission;
  const moneyField = (k: string, label: StringKey, pct?: boolean) => (
    <Field key={k} label={t(label)} value={f(k)} onChangeText={setF(k)} keyboardType="decimal-pad" maxLength={pct ? 6 : 10} editable={canEditFees} ltr />
  );
  const saveCancellation = () => {
    if (!s) return;
    const c = s.cancellation;
    save("cancellation", {
      ...c,
      graceMinutesAfterAccept: int(f("cGrace")),
      responseHours: int(f("cResponse")),
      factory: {
        afterAccept: { ...c.factory.afterAccept, fixedHalalas: hundredths(f("cBeforeFixed")), percentBps: hundredths(f("cBeforePct")) },
        afterStart: { ...c.factory.afterStart, fixedHalalas: hundredths(f("cAfterFixed")), percentBps: hundredths(f("cAfterPct")) },
      },
      providerShareBps: hundredths(f("cToProvider")),
      provider: {
        afterAccept: { ...c.provider.afterAccept, fixedHalalas: hundredths(f("cProvFixed")), percentBps: hundredths(f("cProvPct")) },
        toFactoryBps: hundredths(f("cToCustomer")),
      },
    });
  };

  const proposeBps = hundredths(f("proposePct"));
  const proposal = data?.commissionProposal ?? null;
  const healthNums = [Number(f("hMinOffers")), int(f("hMaxFirst")), Number(f("hMaxCancel"))];

  const commission = Number(f("commissionPct"));
  const commissionBps = Number.isFinite(commission) ? Math.round(commission * 100) : NaN;

  return (
    <Screen title={t("navSettings")} back>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      <AppText variant="bodySm" color="inkMuted">
        {t("settingsHint")}
      </AppText>
      {s && data && (
        <>
          <SectionTitle title={t("setRequests")} />
          <Card style={{ gap: spacing["3"] }}>
            {numberSetting("offerValidityHours", "setOfferValidity")}
            {numberSetting("requestOpenDays", "setRequestOpen")}
            {numberSetting("maxOffersPerRequest", "setMaxOffers")}
            {numberSetting("directRequestMinutes", "setDirectMinutes")}
            {numberSetting("firstOfferAlertMinutes", "setFirstOfferAlert")}
            {numberSetting("ticketResponseMinutes", "setTicketResponse")}
            {numberSetting("workStartHour", "setWorkStart")}
            {numberSetting("workEndHour", "setWorkEnd")}
            {numberSetting("autoConfirmHours", "setAutoConfirm")}
            <AppText variant="label">{t("setIndividualIdentity")}</AppText>
            <Chips value={identity} onChange={setIdentity} options={onOff} />
            <Button
              label={t("saveSetting")}
              variant="secondary"
              disabled={busy || (identity === "on") === s.individualRequiresVerifiedIdentity}
              onPress={() => save("individualRequiresVerifiedIdentity", identity === "on")}
            />
          </Card>

          {/* وضع التجربة (القرار ٧١): الأقسام المفتوحة للطلبات الجديدة. قسم واحد بالأقل. */}
          <SectionTitle title={t("setOpenCategories")} />
          <Card style={{ gap: spacing["3"] }}>
            <AppText variant="bodySm" color="inkMuted">
              {t("setOpenCategoriesHint")}
            </AppText>
            <MultiChips value={openCats} onChange={setOpenCats} options={CATEGORIES.map((c) => ({ value: c.id, label: tl(c.name) }))} />
            <Button label={t("saveSetting")} variant="secondary" disabled={busy || openCats.length === 0} onPress={() => save("openCategories", openCats)} />
          </Card>

          <SectionTitle title={t("setSms")} />
          <Card style={{ gap: spacing["3"] }}>
            <MultiChips value={sms} onChange={setSms} options={SMS.map((x) => ({ value: x.value, label: t(x.label) }))} />
            <Button label={t("saveSetting")} variant="secondary" disabled={busy} onPress={() => save("smsEvents", sms)} />
          </Card>

          <SectionTitle title={t("commitmentTitle")} />
          <Card style={{ gap: spacing["3"] }}>
            <Chips value={commitOn} onChange={setCommitOn} options={onOff} />
            <Field label={t("commitmentWindow")} value={f("windowMonths")} onChangeText={setF("windowMonths")} keyboardType="number-pad" maxLength={2} ltr />
            <Field label={t("commitmentMin")} value={f("minOrders")} onChangeText={setF("minOrders")} keyboardType="number-pad" maxLength={3} ltr />
            <Button
              label={t("saveSetting")}
              variant="secondary"
              disabled={busy || !Number.isInteger(int(f("windowMonths"))) || !Number.isInteger(int(f("minOrders")))}
              onPress={() => save("commitment", { enabled: commitOn === "on", windowMonths: int(f("windowMonths")), minOrders: int(f("minOrders")) })}
            />
          </Card>

          <SectionTitle title={t("setMarket")} />
          <Card style={{ gap: spacing["3"] }}>
            <AppText variant="label">{t("setBuyers")}</AppText>
            <MultiChips
              value={buyers}
              onChange={setBuyers}
              options={[
                { value: "business" as Buyer, label: t("customerBusiness") },
                { value: "individual" as Buyer, label: t("customerIndividual") },
                { value: "provider" as Buyer, label: t("buyerProvider") },
              ]}
            />
            <Field label={t("setTrialDays")} value={f("trialDays")} onChangeText={setF("trialDays")} keyboardType="number-pad" maxLength={3} ltr />
            <Field
              label={t("setPublicMin")}
              value={f("publicMinProducts")}
              onChangeText={setF("publicMinProducts")}
              keyboardType="number-pad"
              maxLength={5}
              ltr
            />
            <Field
              label={t("setExpiryWarning")}
              value={f("expiryWarningDays")}
              onChangeText={setF("expiryWarningDays")}
              keyboardType="number-pad"
              maxLength={2}
              ltr
            />
            <Field
              label={t("setCommission")}
              value={f("commissionPct")}
              onChangeText={setF("commissionPct")}
              keyboardType="decimal-pad"
              maxLength={5}
              editable={data.canEditCommission}
              ltr
            />
            {!data.canEditCommission && (
              <AppText variant="caption" color="inkMuted">
                {t("setCommissionOwner")}
              </AppText>
            )}
            <Button
              label={t("saveSetting")}
              variant="secondary"
              disabled={
                busy ||
                buyers.length === 0 ||
                ["trialDays", "publicMinProducts", "expiryWarningDays"].some((k) => !Number.isInteger(int(f(k)))) ||
                !Number.isInteger(commissionBps)
              }
              onPress={() =>
                save("market", {
                  buyerKinds: buyers,
                  trialDays: int(f("trialDays")),
                  publicMinProducts: int(f("publicMinProducts")),
                  expiryWarningDays: int(f("expiryWarningDays")),
                  // غير المالك: نرسل العمولة كما هي، والخادم يرفض أي تغيير فيها منه.
                  commissionBps: data.canEditCommission ? commissionBps : s.market.commissionBps,
                })
              }
            />
          </Card>

          {/* المدير العام يقترح عمولة جديدة على المالك، وتطلع له في «بانتظار قرارك» (القرار ٧٨). */}
          {!data.canEditCommission && (
            <Card style={{ gap: spacing["3"] }}>
              <AppText variant="label">{t("proposeCommission")}</AppText>
              {proposal && (
                <AppText variant="bodySm" color={proposal.status === "rejected" ? "danger" : "inkMuted"}>
                  {t(`proposalStatus_${proposal.status}` as StringKey, {
                    pct: t("percent", { n: String(proposal.payload.toBps / 100) }),
                    note: proposal.decisionNote ?? "",
                  })}
                </AppText>
              )}
              <Field label={t("proposeCommissionPct")} value={f("proposePct")} onChangeText={setF("proposePct")} keyboardType="decimal-pad" maxLength={5} ltr />
              <Field label={t("proposeCommissionReason")} value={f("proposeReason")} onChangeText={setF("proposeReason")} multiline maxLength={500} />
              <Button
                label={t("proposeCommissionSend")}
                variant="secondary"
                disabled={busy || !Number.isInteger(proposeBps) || f("proposeReason").trim().length < 5}
                onPress={async () => {
                  const ok = await run(
                    () => authed("/v1/admin/approvals/commission", { method: "POST", body: { commissionBps: proposeBps, reason: f("proposeReason").trim() } }),
                    t("proposeCommissionSent"),
                  );
                  if (ok) setForm((m) => ({ ...m, proposePct: "", proposeReason: "" }));
                }}
              />
            </Card>
          )}

          <SectionTitle title={t("setHealthTitle")} />
          <Card style={{ gap: spacing["3"] }}>
            <AppText variant="bodySm" color="inkMuted">
              {t("setHealthHint")}
            </AppText>
            <Field label={t("setHealthMinOffers")} value={f("hMinOffers")} onChangeText={setF("hMinOffers")} keyboardType="decimal-pad" maxLength={4} ltr />
            <Field label={t("setHealthMaxFirstOffer")} value={f("hMaxFirst")} onChangeText={setF("hMaxFirst")} keyboardType="number-pad" maxLength={5} ltr />
            <Field label={t("setHealthMaxCancel")} value={f("hMaxCancel")} onChangeText={setF("hMaxCancel")} keyboardType="decimal-pad" maxLength={5} ltr />
            <Button
              label={t("saveSetting")}
              variant="secondary"
              disabled={busy || healthNums.some((n) => !Number.isFinite(n))}
              onPress={() =>
                save("healthAlerts", { minOffersPerRequest: healthNums[0], maxMinutesToFirstOffer: healthNums[1], maxCancelRatePct: healthNums[2] })
              }
            />
            {canEditFees && (
              <>
                <Field
                  label={t("setRefundApproval")}
                  value={f("refundApproval")}
                  onChangeText={setF("refundApproval")}
                  keyboardType="decimal-pad"
                  maxLength={10}
                  ltr
                />
                <AppText variant="caption" color="inkMuted">
                  {t("setRefundApprovalHint")}
                </AppText>
                <Button
                  label={t("saveSetting")}
                  variant="secondary"
                  disabled={busy || !Number.isInteger(hundredths(f("refundApproval")))}
                  onPress={() => save("refundApprovalHalalas", hundredths(f("refundApproval")))}
                />
              </>
            )}
          </Card>

          <SectionTitle title={t("setCancelTitle")} />
          <Card style={{ gap: spacing["3"] }}>
            <AppText variant="bodySm" color="inkMuted">
              {t(canEditFees ? "setCancelHint" : "setCancelOwner")}
            </AppText>
            <Field
              label={t("setCancelGrace")}
              value={f("cGrace")}
              onChangeText={setF("cGrace")}
              keyboardType="number-pad"
              maxLength={4}
              editable={canEditFees}
              ltr
            />
            <AppText variant="label" weight={700}>
              {t("setCancelCustomerBefore")}
            </AppText>
            {moneyField("cBeforeFixed", "setCancelFixed")}
            {moneyField("cBeforePct", "setCancelPct", true)}
            <AppText variant="label" weight={700}>
              {t("setCancelCustomerAfter")}
            </AppText>
            {moneyField("cAfterFixed", "setCancelFixed")}
            {moneyField("cAfterPct", "setCancelPct", true)}
            {moneyField("cToProvider", "setCancelToProvider", true)}
            <Field
              label={t("setCancelResponse")}
              value={f("cResponse")}
              onChangeText={setF("cResponse")}
              keyboardType="number-pad"
              maxLength={3}
              editable={canEditFees}
              ltr
            />
            <AppText variant="label" weight={700}>
              {t("setCancelProvider")}
            </AppText>
            {moneyField("cProvFixed", "setCancelFixed")}
            {moneyField("cProvPct", "setCancelPct", true)}
            {moneyField("cToCustomer", "setCancelToCustomer", true)}
            {canEditFees && <Button label={t("saveSetting")} variant="secondary" disabled={busy || !cancelValid} onPress={saveCancellation} />}
          </Card>
        </>
      )}
    </Screen>
  );
}
