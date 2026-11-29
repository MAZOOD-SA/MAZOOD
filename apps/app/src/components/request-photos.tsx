// صور مع الطلب (القرار ٦٢، docs/plans/request-photos.md).
// - PhotoPicker: صف صور مصغّرة مع زر حذف لكل صورة، وخانة «أضف صورة» لين يكتمل الحد. يُستخدم قبل الإرسال
//   (صور على الجهاز) وبعده (صور على الخادم ما دام الطلب مفتوح).
// - RequestPhotos: عرض بس (للمزوّد، وللعميل بعد ما ينقفل الطلب).
// الصورة تنضغط فتنفتح كاملة في نافذة. والخادم يشيل موقع GPS وباقي البيانات المخفية قبل الحفظ.
// قبل الرفع تتصغّر الصورة في الجهاز (القرار ٦٣، lib/image-size.ts)، فالرفع أسرع على شبكة الجوال.
import { radius, spacing } from "@mazood/brand";
import { REQUEST_PHOTOS_MAX } from "@mazood/shared";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useState } from "react";
import { Image, Modal, Platform, Pressable, View } from "react-native";
import { fileUrl } from "@/api/client";
import type { RequestPhoto } from "@/api/types";
import { fitWithin, PHOTO_JPEG_QUALITY } from "@/lib/image-size";
import { useI18n } from "@/i18n/I18nProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { IconCamera, IconX } from "./icons";
import { AppText, Row } from "./ui";

/** صورة اختارها المستخدم من جهازه، قبل ما ترتفع. */
export type PickedImage = { key: string; uri: string; name: string; type: string; file?: File };

const THUMB = 88;

/**
 * يصغّر الصورة لو أكبر من الحد (أطول ضلع ١٦٠٠ بكسل، JPEG بجودة ٠٫٨). الصورة الصغيرة ترجع كما هي.
 * لو فشل التصغير لأي سبب ترجع الأصلية: الرفع أهم من التصغير، والخادم ينظّفها في كل الأحوال.
 */
export async function shrinkImage(img: PickedImage): Promise<PickedImage> {
  try {
    const probe = await ImageManipulator.manipulate(img.uri).renderAsync();
    const fit = fitWithin(probe.width, probe.height);
    if (!fit) return img;
    const ref = await ImageManipulator.manipulate(img.uri).resize(fit).renderAsync();
    const saved = await ref.saveAsync({ compress: PHOTO_JPEG_QUALITY, format: SaveFormat.JPEG });
    const name = img.name.replace(/\.[^.]+$/, "") + ".jpg";
    // في الموقع النموذج يحتاج ملف (File)، فنحوّل الرابط اللي رجع لملف.
    const file = Platform.OS === "web" ? new File([await (await fetch(saved.uri)).blob()], name, { type: "image/jpeg" }) : undefined;
    return { ...img, uri: saved.uri, name, type: "image/jpeg", file };
  } catch {
    return img;
  }
}

/**
 * يفتح اختيار صور (JPEG أو PNG، أكثر من وحدة) لين max، ويصغّرها. مصفوفة فاضية لو المستخدم لغى.
 * onPrepare: ينادى بعد ما يختار المستخدم وقبل التصغير (صورة كبيرة تاخذ ثواني)، عشان الشاشة تبيّن إنها تشتغل.
 */
export async function pickImages(max: number, onPrepare?: () => void): Promise<PickedImage[]> {
  if (max <= 0) return [];
  const r = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png"], copyToCacheDirectory: true, multiple: max > 1 });
  if (r.canceled || !r.assets?.length) return [];
  const picked = r.assets.slice(0, max).map((a, i) => ({
    key: `${Date.now()}-${i}-${a.name}`,
    uri: a.uri,
    name: a.name,
    type: a.mimeType ?? "image/jpeg",
    file: a.file ?? undefined,
  }));
  onPrepare?.();
  return Promise.all(picked.map(shrinkImage));
}

/** نموذج الرفع لصورة وحدة: في الموقع الملف نفسه، وفي الجوال رابط الملف على الجهاز. */
export function imageForm(img: PickedImage): FormData {
  const form = new FormData();
  if (Platform.OS === "web" && img.file) form.append("file", img.file);
  else form.append("file", { uri: img.uri, name: img.name, type: img.type } as unknown as Blob);
  return form;
}

/** رابط الصورة من الخادم، أو null لو الرابط فاضي (صورة تجريبية من جلسة سابقة). */
export const photoUri = (p: RequestPhoto) => (p.link.path ? fileUrl(p.link.path) : null);

function Thumb({ uri, onOpen, onRemove, removeLabel }: { uri: string; onOpen: () => void; onRemove?: () => void; removeLabel?: string }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View style={{ width: THUMB, height: THUMB }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("photoOpen")} onPress={onOpen}>
        <Image
          source={{ uri }}
          accessibilityIgnoresInvertColors
          style={{ width: THUMB, height: THUMB, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line }}
        />
      </Pressable>
      {onRemove && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          onPress={onRemove}
          hitSlop={8}
          style={{
            position: "absolute",
            top: -spacing["2"],
            end: -spacing["2"],
            width: 28,
            height: 28,
            borderRadius: radius.full,
            backgroundColor: colors.surfaceRaised,
            borderWidth: 1,
            borderColor: colors.lineStrong,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <IconX size={16} color={colors.ink} />
        </Pressable>
      )}
    </View>
  );
}

/** نافذة تعرض الصورة كاملة. تنقفل بالضغط في أي مكان. */
function Viewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("photoClose")}
        onPress={onClose}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: spacing["4"] }}
      >
        {/* نفس تعتيم نوافذ التأكيد (ConfirmDialog): navy بشفافية، بدون لون جديد. */}
        <View style={{ position: "absolute", top: 0, bottom: 0, start: 0, end: 0, backgroundColor: colors.navy, opacity: 0.85 }} />
        {uri && <Image source={{ uri }} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: "100%", height: "100%", maxWidth: 960 }} />}
      </Pressable>
    </Modal>
  );
}

/**
 * صف الصور مع الإضافة والحذف. items: الصور الحالية (رابط للعرض). busy: رفع شغّال (الخانة تقول «جاري الرفع»).
 * الملاحظة تحت الصف تذكّر إن الصورة ما تنفحص مثل النص: لا رقم جوال ولا لوحة المصنع.
 */
export function PhotoPicker({
  items,
  onAdd,
  onRemove,
  busy,
}: {
  items: { key: string; uri: string | null }[];
  onAdd: () => void;
  onRemove: (key: string) => void;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  const { t, num } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const canAdd = items.length < REQUEST_PHOTOS_MAX;
  return (
    <View style={{ gap: spacing["2"] }}>
      <Row gap="3" style={{ flexWrap: "wrap", paddingTop: spacing["2"] }}>
        {items.map((it, i) =>
          it.uri ? (
            <Thumb
              key={it.key}
              uri={it.uri}
              onOpen={() => setOpen(it.uri)}
              onRemove={() => onRemove(it.key)}
              removeLabel={t("photoRemove", { n: num(i + 1) })}
            />
          ) : null,
        )}
        {canAdd && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("photoAdd")}
            accessibilityState={{ disabled: !!busy, busy: !!busy }}
            disabled={busy}
            onPress={onAdd}
            style={({ pressed }) => ({
              width: THUMB,
              height: THUMB,
              borderRadius: radius.md,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: colors.lineStrong,
              backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
              alignItems: "center",
              justifyContent: "center",
              gap: spacing["1"],
              opacity: busy ? 0.6 : 1,
            })}
          >
            <IconCamera size={24} color={colors.inkMuted} />
            <AppText variant="caption" color="inkMuted" align="center">
              {busy ? t("photoUploading") : t("photoAdd")}
            </AppText>
          </Pressable>
        )}
      </Row>
      <AppText variant="caption" color="inkMuted">
        {t("photoHint", { max: num(REQUEST_PHOTOS_MAX) })}
      </AppText>
      <Viewer uri={open} onClose={() => setOpen(null)} />
    </View>
  );
}

/** صور الطلب للعرض بس. ما يطلع شي لو ما فيه صور. */
export function RequestPhotos({ photos }: { photos?: RequestPhoto[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const list = (photos ?? []).map((p) => ({ id: p.id, uri: photoUri(p) })).filter((p): p is { id: string; uri: string } => !!p.uri);
  if (list.length === 0) return null;
  return (
    <>
      <Row gap="2" style={{ flexWrap: "wrap" }}>
        {list.map((p) => (
          <Thumb key={p.id} uri={p.uri} onOpen={() => setOpen(p.uri)} />
        ))}
      </Row>
      <Viewer uri={open} onClose={() => setOpen(null)} />
    </>
  );
}
