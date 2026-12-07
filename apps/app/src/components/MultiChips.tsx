// أزرار اختيار متعدد (مثل اشتراطات الطلب). نفس شكل Chips، بس تقدر تختار أكثر من واحد، وعليها علامة صح.
import { radius, spacing, layout } from "@mazood/brand";
import { Pressable, View } from "react-native";
import { IconCheck } from "@/components/icons";
import { AppText, focusRing } from "@/components/ui";
import { useTheme } from "@/theme/ThemeProvider";

export function MultiChips({ options, value, onChange }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="list" style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing["2"] }}>
      {options.map((o) => {
        const selected = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            onPress={() => onChange(selected ? value.filter((x) => x !== o.value) : [...value, o.value])}
            style={(state) => [
              {
                minHeight: layout.touchMin,
                flexDirection: "row",
                alignItems: "center",
                gap: spacing["2"],
                borderWidth: 1,
                borderColor: selected ? colors.ink : colors.lineStrong,
                backgroundColor: selected ? colors.surfaceAlt : colors.surface,
                borderRadius: radius.md,
                paddingVertical: spacing["2"],
                paddingHorizontal: spacing["3"],
              },
              focusRing(state, colors),
            ]}
          >
            {selected && <IconCheck size={18} color={colors.ink} />}
            <AppText variant="label" weight={selected ? 600 : 400}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
