// لما تنهار شاشة (خطأ في الكود وقت العرض): بدل شاشة بيضاء، تطلع رسالة واضحة وزرين:
// «حاول مرة ثانية» و«ارجع للرئيسية». والخطأ يتبلّغ للخادم (القرار ٧٣). ولا مرة طريق مسدود.
//
// CrashBoundary: حول الشاشات داخل التطبيق، فالقائمة الجانبية تبقى شغالة. وتنمسح الحالة لما ينتقل
// المستخدم لصفحة ثانية (resetKey = المسار).
// RootCrashScreen: آخر خط دفاع لو انهار غلاف التطبيق نفسه (app/_layout.tsx)، فيجيب الثيم واللغة بنفسه.
import { spacing } from "@mazood/brand";
import { router } from "expo-router";
import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { View } from "react-native";
import { IconBug } from "@/components/icons";
import { AppText, Button } from "@/components/ui";
import { I18nProvider, useI18n } from "@/i18n/I18nProvider";
import { reportError } from "@/lib/report-error";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";

export function CrashScreen({ onRetry, onHome }: { onRetry: () => void; onHome: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: spacing["6"], gap: spacing["4"], backgroundColor: colors.surface }}
    >
      <IconBug size={40} color={colors.inkMuted} />
      <AppText variant="h2" align="center">
        {t("crashTitle")}
      </AppText>
      <AppText color="inkMuted" align="center" style={{ maxWidth: 420 }}>
        {t("crashBody")}
      </AppText>
      <View style={{ gap: spacing["2"], width: "100%", maxWidth: 320 }}>
        <Button label={t("crashRetry")} full onPress={onRetry} />
        <Button label={t("crashHome")} variant="secondary" full onPress={onHome} />
      </View>
    </View>
  );
}

type Props = { children: ReactNode; resetKey: string };
type State = { failed: boolean; failedKey: string | null };

export class CrashBoundary extends Component<Props, State> {
  state: State = { failed: false, failedKey: null };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // انتقل لصفحة ثانية بعد الانهيار: نرجّع الشاشات عادي.
    if (state.failed && state.failedKey !== null && state.failedKey !== props.resetKey) return { failed: false, failedKey: null };
    return null;
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    this.setState({ failedKey: this.props.resetKey });
    reportError(error, this.props.resetKey);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <CrashScreen
        onRetry={() => this.setState({ failed: false, failedKey: null })}
        onHome={() => {
          this.setState({ failed: false, failedKey: null });
          router.replace("/");
        }}
      />
    );
  }
}

export function RootCrashScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    reportError(error);
  }, [error]);
  return (
    <ThemeProvider>
      <I18nProvider>
        <CrashScreen
          onRetry={() => void retry()}
          onHome={() => {
            router.replace("/");
            void retry();
          }}
        />
      </I18nProvider>
    </ThemeProvider>
  );
}
