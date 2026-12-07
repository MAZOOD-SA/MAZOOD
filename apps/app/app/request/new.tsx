// رفع طلب جديد. «إرسال الطلب» هو زر accent الوحيد في الشاشة.
// التحقق من المدخلات هنا للتجربة فقط. في المرحلة ٢ الخادم يتحقق من كل مدخل قبل الحفظ.
import { spacing } from "@mazood/brand";
import { IconAlertTriangle, IconSend } from "@/components/icons";
import { router, useLocalSearchParams } from "expo-router";
import { errorText } from "@/api/mapping";
import { useEffect, useRef, useState } from "react";
import { clearDraft, loadDraft, saveDraft } from "@/api/draft";
import { View } from "react-native";
import { CategoryGrid, CategoryTile } from "@/components/domain";
import { Field } from "@/components/Field";
import { PartTitle, Screen, SectionTitle } from "@/components/layout";
import { imageForm, pickImages, PhotoPicker, type PickedImage } from "@/components/request-photos";
import { AppText, Button, Chips, Notice, OptionTiles } from "@/components/ui";
import { CATEGORIES, categoryById, type CategoryId } from "@/data/categories";
import { SoonCategories, useOpenCategories } from "@/data/open-categories";
import { useStore } from "@/data/store";
import type { When } from "@/data/types";
import { useI18n } from "@/i18n/I18nProvider";
import { useLayout } from "@/lib/layout";
import { containsContactInfo, REQUEST_PHOTOS_MAX, requirementsOf, type OfferWindow } from "@mazood/shared";
import { MultiChips } from "@/components/MultiChips";
import { REQUIREMENT_LABELS } from "@/data/labels";
import type { MyProvider } from "@/api/types";

/** أقل طول للتفاصيل: نفس الشرط اللي في الإرسال، والتلميح يعدّ الباقي وأنت تكتب. */
const MIN_DETAILS = 10;

const DEFAULT_LOCATION = { ar: "مدينة سدير الصناعية · مصنع 14", en: "Sudair Industrial City · Factory 14" };
const DEFAULT_AREA = { ar: "المرحلة الثانية", en: "Phase 2" };

export default function NewRequest() {
  const { t, tl, num } = useI18n();
  const { split } = useLayout();
  const cats = useOpenCategories();
  const { createRequest, profileComplete, factory, upload, authed } = useStore();
  // الفرد في بيته: «المنطقة» تصير «الحي»، وما نعبّي له عنوان افتراضي (القرار ٤١).
  const individual = factory.kind === "individual";
  const defaultArea = individual ? "" : tl(DEFAULT_AREA);
  const defaultLocation = individual ? "" : tl(DEFAULT_LOCATION);
  // «اطلب مرة ثانية»: الطلب الجديد يجي معبّى بنفس تفاصيل الطلب القديم (docs/product.md، القسم ٢).
  const params = useLocalSearchParams<{
    category?: string;
    typeId?: string;
    details?: string;
    area?: string;
    location?: string;
    when?: string;
    /** «اطلب من نفس المزوّد» (القرار ٦٧): من «اطلب من X مرة ثانية». */
    provider?: string;
  }>();
  const initial = CATEGORIES.some((c) => c.id === params.category) ? (params.category as CategoryId) : null;
  const initialType =
    initial && categoryById(initial).types.some((x) => x.id === params.typeId) ? params.typeId! : initial ? categoryById(initial).types[0].id : null;

  const [category, setCategory] = useState<CategoryId | null>(initial);
  const [typeId, setTypeId] = useState<string | null>(initialType);
  const [details, setDetails] = useState(params.details ?? "");
  const [area, setArea] = useState(params.area ?? defaultArea);
  const [location, setLocation] = useState(params.location ?? defaultLocation);
  const [when, setWhen] = useState<When>(params.when === "today" || params.when === "this_week" ? params.when : "tomorrow");
  const [offerWindow, setOfferWindow] = useState<OfferWindow>("open");
  const [requirements, setRequirements] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ category?: string; details?: string; area?: string }>({});
  const [busy, setBusy] = useState(false);
  // الصور تبقى على الجهاز لين ينحفظ الطلب، وبعدها ترتفع واحدة واحدة (القرار ٦٢).
  const [photos, setPhotos] = useState<PickedImage[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // «مزوّديني»: اللي اشتغلوا عندك أو سجّلوا من رابط دعوتك. «all» = كل المزوّدين (الافتراضي).
  const [myProviders, setMyProviders] = useState<MyProvider[]>([]);
  const [direct, setDirect] = useState<string>(params.provider ?? "all");
  useEffect(() => {
    if (!profileComplete) return;
    authed<{ providers: MyProvider[] }>("/v1/factory/providers")
      .then((r) => setMyProviders(r.providers))
      .catch(() => setMyProviders([]));
  }, [authed, profileComplete]);
  // اللي يقدر يستقبل هذا القسم بس. لو تغيّر القسم والمختار ما يغطيه: يرجع «كل المزوّدين».
  const directOptions = myProviders.filter((p) => p.active && category && p.categories.includes(category));
  const directId = directOptions.some((p) => p.id === direct) ? direct : null;

  // لو وصلت بيانات الحساب بعد فتح الشاشة (تحديث الصفحة) والعميل فرد: نشيل عنوان المنشأة الافتراضي.
  useEffect(() => {
    if (!individual) return;
    setArea((a) => (a === tl(DEFAULT_AREA) ? "" : a));
    setLocation((l) => (l === tl(DEFAULT_LOCATION) ? "" : l));
  }, [individual, tl]);

  const cat = category ? categoryById(category) : null;

  // المسودة: نرجّعها لو المستخدم طلع قبل الإرسال (إلا لو فتح الشاشة من قسم معيّن)، ونحفظها مع كل تعديل.
  const [restored, setRestored] = useState(false);
  const draftLoaded = useRef(false);
  useEffect(() => {
    if (initial) {
      draftLoaded.current = true;
      return;
    }
    loadDraft().then((d) => {
      draftLoaded.current = true;
      if (!d) return;
      const c = CATEGORIES.some((x) => x.id === d.category) ? (d.category as CategoryId) : null;
      setCategory(c);
      setTypeId(c && categoryById(c).types.some((x) => x.id === d.typeId) ? d.typeId : c ? categoryById(c).types[0].id : null);
      setDetails(d.details);
      if (d.area) setArea(d.area);
      if (d.location) setLocation(d.location);
      setWhen(d.when);
      setRestored(true);
    });
  }, [initial]);
  useEffect(() => {
    if (!draftLoaded.current) return;
    const id = setTimeout(() => saveDraft({ category, typeId, details, area, location, when }), 400);
    return () => clearTimeout(id);
  }, [category, typeId, details, area, location, when]);

  function discardDraft() {
    clearDraft();
    setRestored(false);
    setCategory(null);
    setTypeId(null);
    setDetails("");
    setArea(defaultArea);
    setLocation(defaultLocation);
    setWhen("tomorrow");
  }

  function pickCategory(id: CategoryId) {
    setCategory(id);
    setRequirements([]);
    setTypeId(categoryById(id).types[0].id);
    setErrors((e) => ({ ...e, category: undefined }));
  }

  async function submit() {
    if (busy) return;
    const next: typeof errors = {};
    if (!category || !typeId) next.category = t("categoryRequired");
    if (details.trim().length < MIN_DETAILS) next.details = t("detailsTooShort");
    if (area.trim().length < 2) next.area = t("areaRequired");
    setErrors(next);
    if (next.category || next.details || next.area || !category || !typeId) return;

    const type = categoryById(category).types.find((x) => x.id === typeId)!;
    setBusy(true);
    setSubmitError(null);
    let created: { id: string; reach: number; uncovered: boolean };
    try {
      created = await createRequest({
        category,
        typeId,
        title: type.name,
        details: details.trim(),
        area: area.trim(),
        location: { ar: location.trim(), en: location.trim() },
        when,
        ...(directId ? { directProviderId: directId } : {}),
        offerWindow,
        ...(requirements.length ? { requirements } : {}),
      });
    } catch (e) {
      setSubmitError(errorText(t, e));
      setBusy(false);
      return;
    }
    // الصور بعد ما ينحفظ الطلب: لو تعثّرت صورة ما يضيع الطلب، وتفاصيل الطلب تقول كم صورة ما ارتفعت وتسمح بإضافتها.
    let failed = 0;
    for (const img of photos) {
      try {
        await upload(`/v1/requests/${created.id}/photos`, imageForm(img));
      } catch {
        failed++;
      }
    }
    // المكافأة الفورية: تفاصيل الطلب تفتح وفيها «وصل طلبك لـ X مزوّد موثّق» (الرقم يعدّ لين يوقف).
    router.replace({
      pathname: "/request/[id]",
      params: {
        id: created.id,
        created: "1",
        reach: String(created.reach),
        ...(created.uncovered ? { uncovered: "1" } : {}),
        ...(failed ? { photosFailed: String(failed) } : {}),
      },
    });
  }

  // قبل أول طلب لازم تكتمل بيانات الحساب (الخادم يرفض بـ profile_incomplete). نوجّهه بزر واضح بدل نموذج ما ينرسل.
  if (!profileComplete) {
    return (
      <Screen title={t("newRequestTitle")} back contentStyle={{ gap: spacing["3"] }}>
        <AppText variant="h2" weight={700}>
          {t("completeProfileFirst")}
        </AppText>
        <AppText color="inkMuted">{t("completeProfileFirstHint")}</AppText>
        <Button label={t("completeProfile")} variant="primary" size="lg" full onPress={() => router.push("/factory-profile")} />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("newRequestTitle")}
      back
      footer={<Button label={t("submitRequest")} icon={IconSend} variant="accent" size="lg" full onPress={submit} disabled={busy || preparing} />}
    >
      {restored && (
        <View style={{ gap: spacing["2"] }}>
          <Notice text={t("draftRestored")} />
          <Button label={t("draftDiscard")} variant="ghost" onPress={discardDraft} />
        </View>
      )}
      {/* ١. وش تحتاج: القسم، والنوع، والتفاصيل (docs/plans/core-screens.md، الخطوة ١). */}
      <PartTitle n={1} title={t("newPartWhat")} />
      <SectionTitle title={t("chooseCategory")} />
      {cat ? (
        <CategoryTile category={cat} onPress={() => setCategory(null)} />
      ) : (
        // نفس جدول الأقسام اللي في الرئيسية: عمودين في الجوال وأربعة في الكمبيوتر، بدون قسم يطلع لحاله بعرض الصف.
        <>
          {/* وضع التجربة (القرار ٧١): الأقسام المفتوحة بس، والباقي «قريبًا». */}
          <CategoryGrid categories={cats.open} columns={split ? 4 : 2} onPick={(c) => pickCategory(c.id)} />
          <SoonCategories soon={cats.soon} />
        </>
      )}
      {errors.category && (
        <AppText variant="bodySm" color="danger">
          {errors.category}
        </AppText>
      )}

      {cat && cat.types.length > 1 && (
        <>
          <SectionTitle title={t("chooseType")} />
          {/* مربعات بإطار ووصف قصير (فكرة ايكيا، المهمة ٤)، بدون فرق سعر: السعر من المزوّد. */}
          <OptionTiles
            value={typeId}
            onChange={setTypeId}
            options={cat.types.map((x) => ({ value: x.id, label: tl(x.name), hint: x.hint ? tl(x.hint) : undefined }))}
          />
        </>
      )}

      <Field
        label={t("detailsLabel")}
        value={details}
        onChangeText={(v) => {
          setDetails(v);
          if (errors.details) setErrors((e) => ({ ...e, details: undefined }));
        }}
        placeholder={t("detailsPlaceholder")}
        multiline
        maxLength={1000}
        error={errors.details}
      />
      {/* التلميح يقول كم باقي وأنت تكتب، بدل ما يطلع الخطأ بعد الضغط. */}
      {!errors.details && details.trim().length > 0 && details.trim().length < MIN_DETAILS && (
        <AppText variant="caption" color="inkMuted">
          {t("detailsRemaining", { n: num(MIN_DETAILS - details.trim().length) })}
        </AppText>
      )}
      {(containsContactInfo(details) || containsContactInfo(area)) && <Notice icon={IconAlertTriangle} text={t("noContactInRequest")} />}

      <SectionTitle title={t("photosTitle")} />
      <PhotoPicker
        items={photos.map((p) => ({ key: p.key, uri: p.uri }))}
        onAdd={async () => {
          const imgs = await pickImages(REQUEST_PHOTOS_MAX - photos.length, () => setPreparing(true));
          setPreparing(false);
          if (imgs.length) setPhotos((list) => [...list, ...imgs].slice(0, REQUEST_PHOTOS_MAX));
        }}
        busy={preparing}
        onRemove={(key) => setPhotos((list) => list.filter((p) => p.key !== key))}
      />

      {/* ٢. وين. */}
      <PartTitle n={2} title={t("newPartWhere")} />
      <Field
        label={t(individual ? "areaLabelIndividual" : "areaLabel")}
        value={area}
        onChangeText={(v) => {
          setArea(v);
          if (errors.area) setErrors((e) => ({ ...e, area: undefined }));
        }}
        maxLength={120}
        error={errors.area}
      />
      <AppText variant="caption" color="inkMuted">
        {t(individual ? "areaHintIndividual" : "areaHint")}
      </AppText>
      <Field label={t("locationLabel")} value={location} onChangeText={setLocation} maxLength={200} />
      <AppText variant="caption" color="inkMuted">
        {t("locationHint")}
      </AppText>

      {/* ٣. متى. */}
      <PartTitle n={3} title={t("newPartWhen")} />
      <Chips<When>
        value={when}
        onChange={setWhen}
        options={[
          { value: "today", label: t("whenToday") },
          { value: "tomorrow", label: t("whenTomorrow") },
          { value: "this_week", label: t("whenThisWeek") },
        ]}
      />

      {/* اشتراطات الطلب (القرار ٧٤): تطلع بس للأقسام اللي لها اشتراطات (النقل أول). */}
      {category && requirementsOf(category).length > 0 && (
        <>
          <SectionTitle title={t("reqTitle")} />
          <MultiChips
            value={requirements}
            onChange={setRequirements}
            options={requirementsOf(category).map((id) => ({ value: id, label: REQUIREMENT_LABELS[id] ? tl(REQUIREMENT_LABELS[id]) : id }))}
          />
          <AppText variant="caption" color="inkMuted">
            {t("reqHint")}
          </AppText>
        </>
      )}

      {/* مدة استقبال العروض (القرار ٦٨). */}
      <SectionTitle title={t("offerWindowTitle")} />
      <Chips<OfferWindow>
        value={offerWindow}
        onChange={setOfferWindow}
        options={[
          { value: "open", label: t("offerWindowOpen") },
          { value: "2h", label: t("offerWindow2h") },
          { value: "today", label: t("offerWindowToday") },
          { value: "first3", label: t("offerWindowFirst3") },
        ]}
      />
      <AppText variant="caption" color="inkMuted">
        {t("offerWindowHint")}
      </AppText>

      {/* «اطلب من نفس المزوّد»: يطلع بس لو عنده مزوّد يغطي القسم. */}
      {directOptions.length > 0 && (
        <>
          <SectionTitle title={t("directSection")} />
          <Chips<string>
            value={directId ?? "all"}
            onChange={setDirect}
            options={[{ value: "all", label: t("directAll") }, ...directOptions.map((p) => ({ value: p.id, label: p.name }))]}
          />
          <AppText variant="caption" color="inkMuted">
            {t("directHint")}
          </AppText>
        </>
      )}

      {submitError && (
        <AppText variant="bodySm" color="danger">
          {submitError}
        </AppText>
      )}
    </Screen>
  );
}
