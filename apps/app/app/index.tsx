// نقطة البداية: إذا المستخدم داخل يروح للرئيسية. وإلا: في الموقع لصفحة الهبوط، وفي التطبيق لشاشة الدخول مباشرة.
import { Redirect } from "expo-router";
import { Platform } from "react-native";
import { SkeletonList } from "@/components/layout";
import { useStore } from "@/data/store";
import { homeRouteFor } from "@/lib/home-route";

export default function Index() {
  const { state, ready, role } = useStore();
  // لين نعرف هل فيه جلسة محفوظة ما نوجّه المستخدم لأي مكان.
  if (!ready) return <SkeletonList />;
  return <Redirect href={state.signedIn ? homeRouteFor(role) : Platform.OS === "web" ? "/welcome" : "/login"} />;
}
