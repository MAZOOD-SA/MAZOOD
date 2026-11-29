import { describe, expect, it } from "vitest";
import { fitWithin, PHOTO_MAX_EDGE } from "./image-size";

describe("تصغير الصور قبل الرفع", () => {
  it("صورة جوال عرضية (٤٠٠٠×٣٠٠٠): العرض يصير الحد", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: PHOTO_MAX_EDGE });
  });
  it("صورة طولية (٣٠٠٠×٤٠٠٠): الطول يصير الحد", () => {
    expect(fitWithin(3000, 4000)).toEqual({ height: PHOTO_MAX_EDGE });
  });
  it("مربعة أكبر من الحد: العرض", () => {
    expect(fitWithin(2000, 2000)).toEqual({ width: PHOTO_MAX_EDGE });
  });
  it("أصغر من الحد أو تساويه: ما تتغيّر", () => {
    expect(fitWithin(1200, 800)).toBeNull();
    expect(fitWithin(PHOTO_MAX_EDGE, 900)).toBeNull();
  });
  it("مقاسات غير معروفة: ما نلمسها", () => {
    expect(fitWithin(0, 0)).toBeNull();
    expect(fitWithin(NaN, 100)).toBeNull();
  });
});
