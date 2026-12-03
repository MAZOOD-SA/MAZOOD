// وضع التجربة (القرار ٧١): الأقسام المفتوحة للطلبات الجديدة، من الخادم (/v1/categories/open).
// لين يوصل الرد، أو لو فشل: نعرض كل الأقسام، والخادم يرفض المقفول بـ category_closed ويطلع للعميل سبب واضح.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api } from "@/api/client";
import { AppText } from "@/components/ui";
import { CATEGORIES, type Category, type CategoryId } from "@/data/categories";
import { useI18n } from "@/i18n/I18nProvider";

let cache: CategoryId[] | null = null;

export function useOpenCategories(): { open: Category[]; soon: Category[] } {
  const [ids, setIds] = useState<CategoryId[] | null>(cache);
  useEffect(() => {
    let alive = true;
    api<{ open: CategoryId[] }>("/v1/categories/open")
      .then((r) => {
        cache = r.open;
        if (alive) setIds(r.open);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!ids) return { open: CATEGORIES, soon: [] };
  return { open: CATEGORIES.filter((c) => ids.includes(c.id)), soon: CATEGORIES.filter((c) => !ids.includes(c.id)) };
}

/** سطر «قريبًا: …» تحت الأقسام، لو فيه أقسام مقفولة. */
export function SoonCategories({ soon }: { soon: Category[] }) {
  const { t, tl } = useI18n();
  if (!soon.length) return null;
  return (
    <View>
      <AppText variant="caption" color="inkMuted">
        {t("categoriesSoon", { list: soon.map((c) => tl(c.name)).join("، ") })}
      </AppText>
    </View>
  );
}
