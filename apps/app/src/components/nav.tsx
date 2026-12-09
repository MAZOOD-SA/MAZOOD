// التنقّل حسب المقاس: في الجوال تبويبات تحت (من expo-router)، وفي التابلت والكمبيوتر قائمة جانبية.
// القائمة أول عنصر في صف، والصف يتبع اتجاه اللغة: على اليمين في العربي، وعلى اليسار في الإنجليزي.
import { layout, radius, spacing } from "@mazood/brand";
import { router, usePathname, type Href } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import type { Category, IconComponent } from "@/data/categories";
import { DOC_LABELS } from "@/data/labels";
import { expiringCopy, type NextStep } from "@/lib/next-step";
import { CategoryIcon } from "./CategoryIcon";
import { useUiTransition } from "./flow";
import { useLayout } from "@/lib/layout";
import { useTheme } from "@/theme/ThemeProvider";
import { LogoMark } from "./Logo";
import { AppText, focusRing } from "./ui";
import { useI18n } from "@/i18n/I18nProvider";
import type { StringKey } from "@/i18n/strings";
import type { Permission } from "@mazood/shared";
import {
  IconBriefcase,
  IconBuildingStore,
  IconShoppingBag,
  IconClipboardList,
  IconMessageCircle,
  IconPencil,
  IconHourglass,
  IconBug,
  IconLink,
  IconHistory,
  IconHome,
  IconListDetails,
  IconLogout,
  IconShieldCheck,
  IconUser,
  IconUsers,
  IconLayoutDashboard,
  IconGauge,
  IconBuildingFactory2,
  IconFlag,
  IconUserX,
  IconChartBar,
  IconSettings,
  IconKey,
  IconBell,
  IconChevronLeft,
  IconChevronRight,
  IconLanguage,
  IconMoon,
  IconSun,
} from "./icons";
import type { DocType } from "@mazood/shared";

export type NavItem = {
  href: Href & string;
  label: string;
  icon: IconComponent;
  /** مسارات ثانية تخلّي العنصر مختار (مثل تفاصيل الطلب تحت «طلباتي»). */
  also?: string[];
  /** رقم صغير جنب العنصر (مثل عدد العروض الجديدة). */
  badge?: number;
};

export function isActive(pathname: string, item: NavItem): boolean {
  if (pathname === item.href || pathname.startsWith(`${item.href}/`)) return true;
  // المسارات الإضافية: «/provider» يطابق نفسه بس، والباقي يطابق اللي تحته (مثل /request/123).
  return (item.also ?? []).some((p) => pathname === p || (p !== "/provider" && pathname.startsWith(`${p}/`)));
}

/** الغلاف: قائمة جانبية + المحتوى في التابلت والكمبيوتر، والمحتوى بس في الجوال. */
export function NavShell({ items, children, ...extras }: SidebarExtras & { items: NavItem[]; children: ReactNode }) {
  const { sidebar } = useLayout();
  if (!sidebar || items.length === 0) return <>{children}</>;
  return (
    <View style={{ flex: 1, flexDirection: "row" }}>
      <Sidebar items={items} {...extras} />
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

/** الإضافات الاختيارية في القائمة الجانبية (docs/plans/design-phase.md، القسم ٢). */
export type SidebarExtras = {
  /** إجراء سريع تحت الشعار (مثل «طلب جديد» للعميل). */
  action?: ReactNode;
  /** بطاقة «خطوتك الجاية»: تطلع بس إذا فيه شي ينتظر. */
  next?: NextStep | null;
  /** قائمة الأقسام: كل الأقسام للعميل، وأقسام المزوّد بس للمزوّد. */
  categories?: { category: Category; onPress: () => void }[];
  /** أدوات تحت: المساعدة واللغة والمظهر. */
  tools?: ReactNode;
  /** بطاقة الحساب مع الخروج. */
  footer?: ReactNode;
};

/**
 * القائمة الجانبية، بالترتيب: الشعار، والإجراء، وبطاقة «خطوتك الجاية»، والروابط مع أرقام اللي ينتظر،
 * والأقسام، وتحت: الأدوات وبطاقة الحساب. الروابط تبقى فوق عشان «طلباتي» تبان من أول نظرة.
 */
/** أقل ارتفاع للشاشة عشان نثبّت الأدوات والحساب تحت. أقل منه (جوال بالعرض أو تكبير ٢٠٠٪) يتمرّرون مع الباقي. */
const PIN_FOOTER_MIN_HEIGHT = 640;

export function Sidebar({ items, action, next, categories, tools, footer }: SidebarExtras & { items: NavItem[] }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const { height } = useWindowDimensions();
  const pinFooter = height >= PIN_FOOTER_MIN_HEIGHT;
  const bottom = (tools || footer) && (
    <View
      style={
        pinFooter
          ? { padding: spacing["4"], paddingTop: spacing["3"], gap: spacing["2"], borderTopWidth: 1, borderTopColor: colors.line }
          : { marginTop: "auto", paddingTop: spacing["4"], gap: spacing["2"] }
      }
    >
      {tools}
      {footer}
    </View>
  );
  const pathname = usePathname();
  return (
    <View accessibilityRole="menu" style={{ width: layout.sidebar, backgroundColor: colors.surfaceAlt, borderEndWidth: 1, borderEndColor: colors.line }}>
      <ScrollView contentContainerStyle={{ padding: spacing["4"], gap: spacing["1"], flexGrow: 1 }}>
        {/* الشعار والاسم يرجّعون للرئيسية (طلب المالك، 23 نوفمبر 2026). الرئيسية أول رابط في القائمة، فتناسب كل نوع حساب. */}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${t("appName")}، ${t("tabHome")}`}
          onPress={() => items[0] && router.push(items[0].href)}
          style={(state) => [
            {
              flexDirection: "row",
              alignItems: "center",
              gap: spacing["2"],
              marginBottom: spacing["4"],
              paddingHorizontal: spacing["2"],
              minHeight: layout.touchMin,
              alignSelf: "flex-start",
              borderRadius: radius.md,
            },
            focusRing(state, colors),
          ]}
        >
          <LogoMark size={30} />
          <AppText variant="h2" weight={700}>
            {t("appName")}
          </AppText>
        </Pressable>
        {action && <View style={{ paddingBottom: spacing["3"] }}>{action}</View>}
        {next && <NextStepAppear step={next} />}
        {items.map((item) => (
          <SidebarLink key={item.href} item={item} active={isActive(pathname, item)} />
        ))}
        {!!categories?.length && (
          <View style={{ paddingTop: spacing["4"], gap: 2 }}>
            <AppText variant="caption" weight={600} color="inkMuted" style={{ paddingHorizontal: spacing["2"], paddingBottom: spacing["1"] }}>
              {t("categories")}
            </AppText>
            {categories.map(({ category, onPress }) => (
              <SidebarCategory key={category.id} category={category} onPress={onPress} />
            ))}
          </View>
        )}
        {!pinFooter && bottom}
      </ScrollView>
      {/* الأدوات وبطاقة الحساب ثابتة تحت لما الشاشة طويلة كفاية، والجزء اللي فوقها يتمرّر. */}
      {pinFooter && bottom}
    </View>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const { colors } = useTheme();
  const { num } = useI18n();
  const Icon = item.icon;
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ selected: active }}
      aria-current={active ? "page" : undefined}
      accessibilityLabel={item.label}
      onPress={() => router.navigate(item.href)}
      style={(state) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["3"],
          minHeight: layout.touchMin,
          paddingHorizontal: spacing["3"],
          borderRadius: radius.md,
          backgroundColor: active ? colors.surface : (state as { hovered?: boolean }).hovered ? colors.line : "transparent",
          borderWidth: 1,
          borderColor: active ? colors.line : "transparent",
        },
        focusRing(state, colors),
      ]}
    >
      <Icon size={20} color={active ? colors.ink : colors.inkMuted} strokeWidth={1.75} />
      <AppText variant="label" weight={active ? 600 : 500} color={active ? "ink" : "inkMuted"} style={{ flex: 1 }}>
        {item.label}
      </AppText>
      {!!item.badge && (
        <View style={{ minWidth: 22, paddingHorizontal: spacing["1"], borderRadius: radius.full, backgroundColor: colors.accent, alignItems: "center" }}>
          <AppText variant="caption" weight={700} color="onAccent">
            {num(item.badge)}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

/** نص بطاقة «خطوتك الجاية» حسب نوعها. */
function nextStepText(
  step: NextStep,
  t: (k: StringKey, v?: Record<string, string>) => string,
  tl: (l: { ar: string; en: string }) => string,
  num: (n: number) => string,
) {
  switch (step.kind) {
    case "completeProfile":
      return { title: t("nextCompleteProfile"), hint: t("nextCompleteProfileHint") };
    case "offers":
      return { title: t("nextOffers", { n: num(step.count) }), hint: t("nextOffersHint") };
    case "docExpired":
      return { title: t("nextDocExpired", { doc: tl(DOC_LABELS[step.docType as DocType]) }), hint: t("nextDocExpiredHint") };
    case "docExpiring": {
      const doc = tl(DOC_LABELS[step.docType as DocType]);
      const copy = expiringCopy(step.daysLeft);
      return { title: t(copy.key, { doc, n: "n" in copy ? num(copy.n) : "" }), hint: t("nextDocExpiringHint") };
    }
    case "newRequests":
      return { title: t("nextNewRequests", { n: num(step.count) }), hint: t("nextNewRequestsHint") };
  }
}

/** البطاقة تظهر بتلاشي ١٥٠ مللي ثانية أول ما توصل بياناتها، بدل ما تقفز وتدفّ الروابط (تقف مع «تقليل الحركة»). */
function NextStepAppear({ step }: { step: NextStep }) {
  const [shown, setShown] = useState(false);
  useEffect(() => setShown(true), []);
  const opacity = useUiTransition(shown);
  return (
    <Animated.View style={{ paddingBottom: spacing["3"], opacity }}>
      <NextStepCard step={step} />
    </Animated.View>
  );
}

/** بطاقة «خطوتك الجاية»: سطح محايد بإطار line (بدون أصفر، قرار المالك ٢٣ نوفمبر)، والضغط يوديه للشاشة اللي فيها الشي. */
function NextStepCard({ step }: { step: NextStep }) {
  const { colors } = useTheme();
  const { t, tl, num, isRTL } = useI18n();
  const { title, hint } = nextStepText(step, t, tl, num);
  const Forward = isRTL ? IconChevronLeft : IconChevronRight;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${t("nextStepTitle")}: ${title}. ${hint}`}
      onPress={() => router.navigate(step.href)}
      style={(state) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["3"],
          padding: spacing["3"],
          borderRadius: radius.md,
          backgroundColor: colors.surfaceAlt,
          borderWidth: 1,
          borderColor: colors.line,
          opacity: state.pressed ? 0.85 : 1,
        },
        focusRing(state, colors),
      ]}
    >
      <IconBell size={20} color={colors.ink} strokeWidth={1.75} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText variant="caption" weight={600} color="ink">
          {t("nextStepTitle")}
        </AppText>
        <AppText variant="label" weight={700} color="ink">
          {title}
        </AppText>
        <AppText variant="caption" color="inkMuted">
          {hint}
        </AppText>
      </View>
      <Forward size={18} color={colors.inkMuted} strokeWidth={1.75} />
    </Pressable>
  );
}

/** صف قسم في القائمة: دائرة القسم بلونه مع الاسم. ارتفاعه ٤٤ (أقل مساحة لمس)، لأن hitSlop ما يشتغل في الويب. */
function SidebarCategory({ category, onPress }: { category: Category; onPress: () => void }) {
  const { colors } = useTheme();
  const { tl } = useI18n();
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={tl(category.name)}
      onPress={onPress}
      style={(state) => [
        {
          flexDirection: "row",
          alignItems: "center",
          gap: spacing["3"],
          minHeight: layout.touchMin,
          paddingHorizontal: spacing["2"],
          borderRadius: radius.md,
          backgroundColor: (state as { hovered?: boolean }).hovered ? colors.line : "transparent",
        },
        focusRing(state, colors),
      ]}
    >
      <CategoryIcon category={category} size={26} />
      <AppText variant="label" weight={500} color="ink" numberOfLines={1} style={{ flex: 1 }}>
        {tl(category.name)}
      </AppText>
    </Pressable>
  );
}

/** زر صغير في أدوات القائمة (مساعدة، اللغة، المظهر). */
export function SidebarTool({
  icon: Icon,
  label,
  accessibilityLabel,
  onPress,
}: {
  icon: IconComponent;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={(state) => [
        {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing["2"],
          minHeight: layout.touchMin,
          paddingHorizontal: spacing["2"],
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: (state as { hovered?: boolean }).hovered ? colors.lineStrong : colors.line,
        },
        focusRing(state, colors),
      ]}
    >
      <Icon size={18} color={colors.inkMuted} strokeWidth={1.75} />
      <AppText variant="caption" weight={500} color="ink" numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * أدوات القائمة: أي زر إضافي (مثل «مساعدة») في صف لحاله، وتحته اللغة والمظهر جنب بعض.
 * المظهر يتبدّل بين الفاتح والداكن حسب الظاهر الحين.
 */
export function LanguageThemeTools({ children }: { children?: ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const { name, setMode } = useTheme();
  const target = name === "dark" ? "light" : "dark";
  const targetLabel = t(target === "dark" ? "themeDark" : "themeLight");
  return (
    <View style={{ gap: spacing["2"] }}>
      {children && <View style={{ flexDirection: "row" }}>{children}</View>}
      <View style={{ flexDirection: "row", gap: spacing["2"] }}>
        <SidebarTool
          icon={IconLanguage}
          label={t("langToggle")}
          accessibilityLabel={t("langToggleLabel")}
          onPress={() => setLocale(locale === "ar" ? "en" : "ar")}
        />
        <SidebarTool
          icon={target === "dark" ? IconMoon : IconSun}
          label={targetLabel}
          accessibilityLabel={t("themeToggleLabel", { mode: targetLabel })}
          onPress={() => setMode(target)}
        />
      </View>
    </View>
  );
}

/**
 * عناصر القائمة لكل نوع حساب. مكان واحد: التبويبات في الجوال والقائمة الجانبية في الكمبيوتر
 * تاخذ من هنا، فما يختلف الترتيب بين الجهازين.
 */
export function navItemsFor(
  role: "factory" | "provider" | "staff" | null,
  t: (k: StringKey) => string,
  allowed: (p: Permission) => boolean,
  counts: { newOffers?: number; seller?: boolean } = {},
): NavItem[] {
  if (role === "factory")
    return [
      { href: "/home", label: t("tabHome"), icon: IconHome, also: ["/request/new", "/notifications"] },
      { href: "/requests", label: t("tabRequests"), icon: IconClipboardList, also: ["/request", "/purchase"], badge: counts.newOffers },
      { href: "/shop", label: t("tabMarket"), icon: IconShoppingBag, also: ["/market"] },
      ...(counts.seller ? [{ href: "/store" as const, label: t("tabStore"), icon: IconBuildingStore, also: ["/seller"] }] : []),
      { href: "/account", label: t("tabAccount"), icon: IconUser, also: ["/factory-profile", "/invoices", "/invoice"] },
    ];
  if (role === "provider")
    return [
      { href: "/provider/requests", label: t("tabAvailable"), icon: IconListDetails, also: ["/provider/request"] },
      { href: "/provider/work", label: t("tabWork"), icon: IconBriefcase, also: ["/provider/job"] },
      { href: "/provider/market", label: t("tabMarket"), icon: IconShoppingBag, also: ["/provider/purchases", "/market", "/purchase"] },
      { href: "/provider/account", label: t("tabAccount"), icon: IconUser, also: ["/provider/profile", "/provider/upload", "/provider"] },
    ];
  if (role === "staff")
    return [
      // كل قسم يظهر بس لو الدور له صلاحيته (والخادم يفحص كل طلب بنفسه). الترتيب: الشغل اليومي أول، والإعدادات آخر.
      // لوحة المالك أول شي للمالك (القرار ٧٨). و«بانتظارك» تبقى له في القائمة.
      ...(allowed("owner.dashboard") ? [{ href: "/admin/owner" as const, label: t("navOwner"), icon: IconGauge }] : []),
      { href: "/admin", label: t("navOverview"), icon: IconLayoutDashboard },
      ...(allowed("providers.view") || allowed("sellers.review")
        ? [{ href: "/admin/verification" as const, label: t("navVerification"), icon: IconShieldCheck, also: ["/admin/provider", "/admin/seller"] }]
        : []),
      ...(allowed("customers.view")
        ? [{ href: "/admin/customers" as const, label: t("navCustomers"), icon: IconBuildingFactory2, also: ["/admin/customer"] }]
        : []),
      ...(allowed("support.tickets") ? [{ href: "/admin/tickets" as const, label: t("navTickets"), icon: IconMessageCircle, also: ["/admin/ticket"] }] : []),
      ...(allowed("requests.view")
        ? [{ href: "/admin/requests" as const, label: t("navRequestsAdmin"), icon: IconClipboardList, also: ["/admin/request"] }]
        : []),
      ...(allowed("requests.followup") ? [{ href: "/admin/late" as const, label: t("navLate"), icon: IconHourglass }] : []),
      ...(allowed("invites.manage") ? [{ href: "/admin/invites" as const, label: t("navInvites"), icon: IconLink }] : []),
      ...(allowed("disputes.manage") ? [{ href: "/admin/disputes" as const, label: t("navDisputes"), icon: IconFlag, also: ["/admin/dispute"] }] : []),
      ...(allowed("market.moderate") || allowed("subscriptions.manage")
        ? [{ href: "/admin/market" as const, label: t("navMarketAdmin"), icon: IconBuildingStore }]
        : []),
      ...(allowed("accounts.delete") ? [{ href: "/admin/deletions" as const, label: t("navDeletions"), icon: IconUserX }] : []),
      ...(allowed("reports.view") ? [{ href: "/admin/stats" as const, label: t("navStats"), icon: IconChartBar }] : []),
      ...(allowed("staff.manage") ? [{ href: "/admin/staff" as const, label: t("staffTitle"), icon: IconUsers }] : []),
      ...(allowed("content.manage") ? [{ href: "/admin/content" as const, label: t("navContent"), icon: IconPencil }] : []),
      ...(allowed("settings.manage") ? [{ href: "/admin/settings" as const, label: t("navSettings"), icon: IconSettings }] : []),
      ...(allowed("permissions.manage") ? [{ href: "/admin/permissions" as const, label: t("navPermissions"), icon: IconKey }] : []),
      ...(allowed("audit.view") ? [{ href: "/admin/audit" as const, label: t("auditTitle"), icon: IconHistory }] : []),
      ...(allowed("errors.view") ? [{ href: "/admin/errors" as const, label: t("navErrors"), icon: IconBug }] : []),
    ];
  return [];
}

/** بطاقة الحساب أسفل القائمة الجانبية: الاسم ونوع الحساب، وزر الخروج. */
export function AccountCard({ title, subtitle, onSignOut }: { title: string; subtitle: string; onSignOut: () => void }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing["2"],
        padding: spacing["3"],
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surfaceRaised,
      }}
    >
      <View style={{ width: 36, height: 36, borderRadius: radius.full, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
        <IconUser size={18} color={colors.inkMuted} strokeWidth={1.75} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="label" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="caption" color="inkMuted" numberOfLines={1}>
          {subtitle}
        </AppText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("signOut")}
        onPress={onSignOut}
        style={(state) => [
          { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
          focusRing(state, colors),
        ]}
      >
        <IconLogout size={20} color={colors.inkMuted} strokeWidth={1.75} />
      </Pressable>
    </View>
  );
}
