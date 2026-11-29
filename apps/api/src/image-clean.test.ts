import { describe, expect, it } from "vitest";
import { stripImageMetadata } from "./image-clean.ts";

const seg = (marker: number, payload: Buffer) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
};

/** EXIF فيه الاتجاه ونص يشبه موقع GPS، عشان نتأكد إنه ينشال. */
function exif(orientation: number, littleEndian = false): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 * 2 + 4 + 32);
  const w16 = (v: number, o: number) => (littleEndian ? tiff.writeUInt16LE(v, o) : tiff.writeUInt16BE(v, o));
  const w32 = (v: number, o: number) => (littleEndian ? tiff.writeUInt32LE(v, o) : tiff.writeUInt32BE(v, o));
  tiff.write(littleEndian ? "II" : "MM", 0, "latin1");
  w16(42, 2);
  w32(8, 4);
  w16(2, 8);
  w16(0x010f, 10); // Make
  w16(2, 12);
  w32(4, 14);
  tiff.write("ACME", 18, "latin1");
  w16(0x0112, 22); // Orientation
  w16(3, 24);
  w32(1, 26);
  w16(orientation, 30);
  tiff.write("GPSLatitude 26.123 GPSLongitude 45.9", 38, "latin1");
  return Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
}

const APP0 = seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"));
const DQT = seg(0xdb, Buffer.alloc(65, 1));
const SCAN = Buffer.concat([seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56]), Buffer.from([0xff, 0xd9])]);

function jpeg(...parts: Buffer[]) {
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, SCAN]);
}

describe("تنظيف البيانات الوصفية من JPEG", () => {
  it("يشيل EXIF (مع الموقع ونوع الجهاز) والتعليقات، ويخلي بيانات الصورة كما هي", () => {
    const input = jpeg(APP0, seg(0xe1, exif(1)), seg(0xfe, Buffer.from("taken at home", "latin1")), DQT);
    const out = stripImageMetadata(input, "image/jpeg")!;
    expect(out).not.toBeNull();
    expect(out.toString("latin1")).not.toContain("GPS");
    expect(out.toString("latin1")).not.toContain("ACME");
    expect(out.toString("latin1")).not.toContain("taken at home");
    expect(out.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    expect(out.includes(DQT)).toBe(true);
    expect(out.subarray(out.length - SCAN.length)).toEqual(SCAN);
    // اتجاه ١ (عادي): ما نحتاج نرجّع EXIF أصلًا.
    expect(out.includes(Buffer.from("Exif\0\0", "latin1"))).toBe(false);
  });

  it("يرجّع الاتجاه بس لما الصورة مدوّرة (مثل صور الجوال)، بالترتيبين", () => {
    for (const le of [false, true]) {
      const out = stripImageMetadata(jpeg(APP0, seg(0xe1, exif(6, le)), DQT), "image/jpeg")!;
      expect(out.toString("latin1")).not.toContain("GPS");
      const at = out.indexOf(Buffer.from("Exif\0\0", "latin1"));
      expect(at).toBeGreaterThan(0);
      // APP0 يبقى أول مقطع، وEXIF الصغير بعده.
      expect(out.subarray(2, 4)).toEqual(Buffer.from([0xff, 0xe0]));
      expect(out[at - 4]).toBe(0xff);
      expect(out[at - 3]).toBe(0xe1);
      // الاتجاه ٦ موجود في الوسم الوحيد.
      expect(out.readUInt16BE(at + 6 + 18)).toBe(6);
    }
  });

  it("يشيل XMP وأي مقطع APP2 إلى APP15", () => {
    const out = stripImageMetadata(
      jpeg(seg(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<gps/>", "latin1")), seg(0xed, Buffer.from("IPTC city")), DQT),
      "image/jpeg",
    )!;
    expect(out.toString("latin1")).not.toContain("adobe");
    expect(out.toString("latin1")).not.toContain("IPTC");
  });

  it("ملف مقطوع أو مو JPEG: يرجع null", () => {
    expect(stripImageMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x10, 0x00]), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(Buffer.from("not a jpeg"), "image/jpeg")).toBeNull();
  });
});

describe("تنظيف البيانات الوصفية من PNG", () => {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
  };
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const IHDR = chunk("IHDR", Buffer.alloc(13, 1));
  const IDAT = chunk("IDAT", Buffer.from([1, 2, 3]));
  const IEND = chunk("IEND", Buffer.alloc(0));

  it("يشيل النصوص وeXIf ووقت التعديل، ويخلي مقاطع الصورة", () => {
    const input = Buffer.concat([
      SIG,
      IHDR,
      chunk("tEXt", Buffer.from("Location\0Sudair")),
      chunk("eXIf", Buffer.from("MM GPS")),
      chunk("tIME", Buffer.alloc(7)),
      IDAT,
      IEND,
    ]);
    const out = stripImageMetadata(input, "image/png")!;
    expect(out).toEqual(Buffer.concat([SIG, IHDR, IDAT, IEND]));
  });

  it("PNG بدون نهاية (IEND): يرجع null", () => {
    expect(stripImageMetadata(Buffer.concat([SIG, IHDR, IDAT]), "image/png")).toBeNull();
  });
});
