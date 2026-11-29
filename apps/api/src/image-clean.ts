// تنظيف البيانات الوصفية من الصور قبل الحفظ (القرار ٦٢، docs/plans/request-photos.md).
//
// ليش: صور الجوال فيها غالبًا موقع التصوير (GPS) ونوع الجهاز ووقت التصوير، مخفية داخل الملف (EXIF).
// المزوّد يشوف صور الطلب قبل ما ينقبل عرضه، يعني قبل ما يحق له يعرف موقع العميل بالضبط.
// فنشيل كل البيانات الوصفية، ونخلي الصورة نفسها كما هي بايت ببايت (بدون إعادة ضغط ولا تغيير في الجودة).
//
// JPEG: نشيل مقاطع APP1 إلى APP15 (EXIF وXMP وغيرها) والتعليقات (COM). ونرجّع «اتجاه الصورة» بس
//       في EXIF صغير جديد، لأن الجوالات تحفظ الصورة مقلوبة وتعتمد على هذا الرقم عشان تنعرض صح.
// PNG:  نشيل مقاطع النص (tEXt وzTXt وiTXt) وeXIf ووقت التعديل (tIME).
//
// أي ملف ما نقدر نقراه صح يرجع null، والمسار يرفضه. ما نحفظ ملف ما نظّفناه.

const JPEG_SOI = 0xd8;
const JPEG_SOS = 0xda;
const JPEG_EOI = 0xd9;
const JPEG_APP1 = 0xe1;
const JPEG_COM = 0xfe;

/** الاتجاه (١ إلى ٨) من مقطع EXIF، أو null لو ما فيه أو المقطع غير سليم. */
function readExifOrientation(seg: Buffer): number | null {
  // المقطع: "Exif\0\0" ثم رأس TIFF.
  if (seg.length < 14 || seg.toString("latin1", 0, 6) !== "Exif\0\0") return null;
  const tiff = seg.subarray(6);
  const order = tiff.toString("latin1", 0, 2);
  if (order !== "II" && order !== "MM") return null;
  const le = order === "II";
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) return null;
    if (u16(e) === 0x0112) {
      const v = u16(e + 8);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

/** مقطع APP1 فيه EXIF بأقل شي ممكن: وسم «الاتجاه» بس. */
function orientationOnlyApp1(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write("MM", 0, "latin1");
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4); // أول IFD بعد الرأس مباشرة
  tiff.writeUInt16BE(1, 8); // عنصر واحد
  tiff.writeUInt16BE(0x0112, 10); // Orientation
  tiff.writeUInt16BE(3, 12); // SHORT
  tiff.writeUInt32BE(1, 14); // عدد القيم
  tiff.writeUInt16BE(orientation, 18); // القيمة (والبايتين بعدها صفر)
  tiff.writeUInt32BE(0, 22); // ما فيه IFD بعده
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, JPEG_APP1, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

function cleanJpeg(bytes: Buffer): Buffer | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== JPEG_SOI) return null;
  const kept: Buffer[] = [bytes.subarray(0, 2)];
  let orientation: number | null = null;
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    // بايتات تعبئة (FF FF ...) مسموحة قبل العلامة.
    while (i < bytes.length && bytes[i] === 0xff) i++;
    if (i >= bytes.length) return null;
    const marker = bytes[i];
    const start = i - 1;
    i++;
    if (marker === JPEG_EOI) {
      kept.push(Buffer.from([0xff, JPEG_EOI]));
      break;
    }
    // علامات بدون طول (RST0-7 و TEM).
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      kept.push(Buffer.from([0xff, marker]));
      continue;
    }
    if (i + 2 > bytes.length) return null;
    const len = bytes.readUInt16BE(i);
    if (len < 2 || i + len > bytes.length) return null;
    const end = i + len;
    if (marker === JPEG_SOS) {
      // بعد بداية البيانات المضغوطة: الباقي كله صورة، ننسخه كما هو.
      kept.push(bytes.subarray(start, bytes.length));
      break;
    }
    const isMeta = (marker >= JPEG_APP1 && marker <= 0xef) || marker === JPEG_COM;
    if (isMeta) {
      if (marker === JPEG_APP1 && orientation === null) orientation = readExifOrientation(bytes.subarray(i + 2, end));
    } else {
      kept.push(Buffer.from([0xff, marker]), bytes.subarray(i, end));
    }
    i = end;
  }
  // الاتجاه يرجع بعد SOI (وبعد APP0 لو موجود، عشان ترتيب JFIF يبقى صحيح).
  if (orientation && orientation !== 1) {
    const app1 = orientationOnlyApp1(orientation);
    const hasApp0 = kept[1] && kept[1][1] === 0xe0;
    kept.splice(hasApp0 ? 3 : 1, 0, app1);
  }
  return Buffer.concat(kept);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function cleanPng(bytes: Buffer): Buffer | null {
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  const kept: Buffer[] = [PNG_SIGNATURE];
  let i = 8;
  let sawEnd = false;
  while (i < bytes.length) {
    if (i + 12 > bytes.length) return null;
    const len = bytes.readUInt32BE(i);
    const type = bytes.toString("latin1", i + 4, i + 8);
    const end = i + 12 + len;
    if (end > bytes.length) return null;
    if (!PNG_DROP.has(type)) kept.push(bytes.subarray(i, end));
    i = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  return sawEnd ? Buffer.concat(kept) : null;
}

/** الصورة بدون بيانات وصفية، أو null لو الملف مو صورة سليمة من النوع المذكور. */
export function stripImageMetadata(bytes: Buffer, mime: "image/jpeg" | "image/png"): Buffer | null {
  try {
    return mime === "image/jpeg" ? cleanJpeg(bytes) : cleanPng(bytes);
  } catch {
    return null;
  }
}
