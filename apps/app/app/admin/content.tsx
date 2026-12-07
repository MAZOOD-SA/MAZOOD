// «المحتوى» (المرحلة ٦، القرار ٧٧): الأسئلة الشائعة لصفحة «مساعدة»، ونصوص التنبيهات. للمدير العام والمالك.
// كل تعديل يظهر على طول وينكتب في سجل الإجراءات. الإجراء المكتوب: docs/admin/procedures/edit-faq-or-message.md
import { spacing } from "@mazood/brand";
import type { FaqAudience, FaqEntry, NotificationEvent } from "@mazood/shared";
import { useState } from "react";
import { View } from "react-native";
import { ActionNotices } from "@/components/admin";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Field } from "@/components/Field";
import { IconArrowBackUp, IconPencil, IconPlus, IconTrash } from "@/components/icons";
import { Screen, SectionTitle } from "@/components/layout";
import { AppText, Badge, Button, Card, Chips, Row } from "@/components/ui";
import { useStore } from "@/data/store";
import { useAction, useLoad } from "@/data/useAdmin";
import { useI18n } from "@/i18n/I18nProvider";

type Tab = "faq" | "templates";

export default function ContentScreen() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("faq");
  return (
    <Screen title={t("navContent")} back>
      <AppText variant="bodySm" color="inkMuted">
        {t("contentHint")}
      </AppText>
      <Chips
        value={tab}
        onChange={setTab}
        options={[
          { value: "faq", label: t("contentFaq") },
          { value: "templates", label: t("contentTemplates") },
        ]}
      />
      {tab === "faq" ? <FaqEditor /> : <Templates />}
    </Screen>
  );
}

// ───────── الأسئلة الشائعة ─────────

type Draft = { id: string | null; audience: FaqAudience; questionAr: string; answerAr: string; questionEn: string; answerEn: string; hidden: boolean };
const EMPTY: Draft = { id: null, audience: "factory", questionAr: "", answerAr: "", questionEn: "", answerEn: "", hidden: false };

function FaqEditor() {
  const { t } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<{ items: FaqEntry[] }>("/v1/admin/content/faq");
  const { busy, failure, done, run } = useAction(reload);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<FaqEntry | null>(null);
  const items = data?.items ?? [];

  const bodyOf = (d: Draft) => ({
    audience: d.audience,
    questionAr: d.questionAr.trim(),
    answerAr: d.answerAr.trim(),
    questionEn: d.questionEn.trim(),
    answerEn: d.answerEn.trim(),
    hidden: d.hidden,
  });
  const save = async (d: Draft) => {
    const ok = await run(
      () =>
        d.id
          ? authed(`/v1/admin/content/faq/${d.id}`, { method: "PUT", body: bodyOf(d) })
          : authed("/v1/admin/content/faq", { method: "POST", body: bodyOf(d) }),
      t("faqSaved"),
    );
    if (ok) setDraft(null);
  };
  const toggle = (e: FaqEntry) =>
    run(
      () =>
        authed(`/v1/admin/content/faq/${e.id}`, {
          method: "PUT",
          body: { audience: e.audience, questionAr: e.q.ar, answerAr: e.a.ar, questionEn: e.q.en, answerEn: e.a.en, hidden: !e.hidden },
        }),
      t("faqSaved"),
    );
  const move = (audience: FaqAudience, index: number, by: -1 | 1) => {
    const ids = items.filter((x) => x.audience === audience).map((x) => x.id);
    const j = index + by;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    return run(() => authed("/v1/admin/content/faq/order", { method: "PUT", body: { audience, ids } }), t("faqMoved"));
  };
  const valid = (d: Draft) => [d.questionAr, d.answerAr, d.questionEn, d.answerEn].every((x) => x.trim().length >= 2);

  return (
    <View style={{ gap: spacing["3"] }}>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      {draft ? (
        <Card style={{ gap: spacing["2"] }}>
          <AppText variant="label">{t("faqAudience")}</AppText>
          <Chips
            value={draft.audience}
            onChange={(audience) => setDraft({ ...draft, audience })}
            options={[
              { value: "factory", label: t("helpForCustomers") },
              { value: "provider", label: t("helpForProviders") },
            ]}
          />
          <Field label={t("faqQuestionAr")} value={draft.questionAr} onChangeText={(v) => setDraft({ ...draft, questionAr: v })} maxLength={200} />
          <Field label={t("faqAnswerAr")} value={draft.answerAr} onChangeText={(v) => setDraft({ ...draft, answerAr: v })} multiline maxLength={2000} />
          <Field label={t("faqQuestionEn")} value={draft.questionEn} onChangeText={(v) => setDraft({ ...draft, questionEn: v })} maxLength={200} ltr />
          <Field label={t("faqAnswerEn")} value={draft.answerEn} onChangeText={(v) => setDraft({ ...draft, answerEn: v })} multiline maxLength={2000} ltr />
          <Chips
            value={draft.hidden ? "hidden" : "visible"}
            onChange={(v) => setDraft({ ...draft, hidden: v === "hidden" })}
            options={[
              { value: "visible", label: t("faqVisible") },
              { value: "hidden", label: t("faqHidden") },
            ]}
          />
          <Row>
            <Button label={t("faqSave")} disabled={busy || !valid(draft)} onPress={() => save(draft)} />
            <Button label={t("cancel")} variant="ghost" onPress={() => setDraft(null)} />
          </Row>
        </Card>
      ) : (
        <Button label={t("faqAdd")} icon={IconPlus} variant="secondary" onPress={() => setDraft(EMPTY)} />
      )}

      {(["factory", "provider"] as const).map((audience) => (
        <View key={audience} style={{ gap: spacing["2"] }}>
          <SectionTitle title={t(audience === "factory" ? "helpForCustomers" : "helpForProviders")} />
          {items
            .filter((x) => x.audience === audience)
            .map((e, i, list) => (
              <Card key={e.id} style={{ gap: spacing["1"] }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <AppText weight={600} style={{ flex: 1 }}>
                    {e.q.ar}
                  </AppText>
                  {e.hidden && <Badge label={t("faqHidden")} tone="muted" />}
                </Row>
                <AppText variant="bodySm" color="inkMuted" numberOfLines={3}>
                  {e.a.ar}
                </AppText>
                <Row style={{ flexWrap: "wrap" }}>
                  <Button
                    label={t("faqEdit")}
                    icon={IconPencil}
                    variant="ghost"
                    disabled={busy}
                    onPress={() =>
                      setDraft({ id: e.id, audience: e.audience, questionAr: e.q.ar, answerAr: e.a.ar, questionEn: e.q.en, answerEn: e.a.en, hidden: e.hidden })
                    }
                  />
                  <Button label={t(e.hidden ? "faqVisible" : "faqHidden")} variant="ghost" disabled={busy} onPress={() => toggle(e)} />
                  <Button label={t("faqUp")} variant="ghost" disabled={busy || i === 0} onPress={() => move(audience, i, -1)} />
                  <Button label={t("faqDown")} variant="ghost" disabled={busy || i === list.length - 1} onPress={() => move(audience, i, 1)} />
                  <Button label={t("faqDelete")} icon={IconTrash} variant="ghost" tone="danger" disabled={busy} onPress={() => setDeleting(e)} />
                </Row>
              </Card>
            ))}
        </View>
      ))}

      <ConfirmDialog
        visible={!!deleting}
        title={t("faqDelete")}
        body={t("faqDeleteConfirm")}
        confirmLabel={t("faqDelete")}
        cancelLabel={t("cancel")}
        confirmVariant="primary"
        busy={busy}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const e = deleting;
          if (!e) return;
          const ok = await run(() => authed(`/v1/admin/content/faq/${e.id}`, { method: "DELETE" }), t("faqDeleted"));
          if (ok) setDeleting(null);
        }}
      />
    </View>
  );
}

// ───────── نصوص التنبيهات ─────────

type Template = { event: NotificationEvent; default: { ar: string; en: string }; override: { ar: string; en: string } | null };

function Templates() {
  const { t } = useI18n();
  const { authed } = useStore();
  const { data, error, reload } = useLoad<{ templates: Template[] }>("/v1/admin/content/templates");
  const { busy, failure, done, run } = useAction(reload);
  const [editing, setEditing] = useState<{ event: NotificationEvent; ar: string; en: string } | null>(null);

  return (
    <View style={{ gap: spacing["3"] }}>
      <ActionNotices error={error ? t(error) : null} failure={failure} done={done} />
      <AppText variant="caption" color="inkMuted">
        {t("templateVarsHint")}
      </AppText>
      {data?.templates.map((x) => {
        const current = x.override ?? x.default;
        const open = editing?.event === x.event;
        return (
          <Card key={x.event} style={{ gap: spacing["1"] }}>
            <Row style={{ justifyContent: "space-between" }}>
              <AppText variant="caption" color="inkMuted" style={{ flex: 1 }}>
                {x.event}
              </AppText>
              <Badge label={t(x.override ? "templateCustom" : "templateDefault")} tone={x.override ? "new" : "muted"} />
            </Row>
            {open && editing ? (
              <>
                <Field label={t("templateArabic")} value={editing.ar} onChangeText={(ar) => setEditing({ ...editing, ar })} multiline maxLength={300} />
                <Field label={t("templateEnglish")} value={editing.en} onChangeText={(en) => setEditing({ ...editing, en })} multiline maxLength={300} ltr />
                <AppText variant="caption" color="inkMuted">
                  {t("templateDefault")}: {x.default.ar}
                </AppText>
                <Row style={{ flexWrap: "wrap" }}>
                  <Button
                    label={t("templateSave")}
                    disabled={busy || editing.ar.trim().length < 5 || editing.en.trim().length < 5}
                    onPress={async () => {
                      const ok = await run(
                        () => authed(`/v1/admin/content/templates/${x.event}`, { method: "PUT", body: { ar: editing.ar.trim(), en: editing.en.trim() } }),
                        t("templateSaved"),
                      );
                      if (ok) setEditing(null);
                    }}
                  />
                  <Button label={t("cancel")} variant="ghost" onPress={() => setEditing(null)} />
                </Row>
              </>
            ) : (
              <>
                <AppText>{current.ar}</AppText>
                <Row style={{ flexWrap: "wrap" }}>
                  <Button
                    label={t("faqEdit")}
                    icon={IconPencil}
                    variant="ghost"
                    disabled={busy}
                    onPress={() => setEditing({ event: x.event, ar: current.ar, en: current.en })}
                  />
                  {x.override && (
                    <Button
                      label={t("templateReset")}
                      icon={IconArrowBackUp}
                      variant="ghost"
                      disabled={busy}
                      onPress={() => run(() => authed(`/v1/admin/content/templates/${x.event}`, { method: "DELETE" }), t("templateResetDone"))}
                    />
                  )}
                </Row>
              </>
            )}
          </Card>
        );
      })}
    </View>
  );
}
