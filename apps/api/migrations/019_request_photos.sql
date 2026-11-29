-- صور مع الطلب (القرار ٦٢، docs/plans/request-photos.md).
-- العميل يرفق حتى ٣ صور (REQUEST_PHOTOS_MAX في packages/shared) ما دام الطلب مفتوح للعروض.
-- الصورة تنحفظ بعد تنظيف البيانات الوصفية (موقع GPS وغيره) في apps/api/src/image-clean.ts.
-- الملف نفسه في التخزين الخاص، وهنا مفتاحه بس. يشوفه صاحب الطلب والمزوّدين اللي يشوفون الطلب، بروابط مؤقتة.
CREATE TABLE request_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  uuid NOT NULL REFERENCES requests(id),
  storage_key text NOT NULL UNIQUE,
  mime_type   text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
  size_bytes  integer NOT NULL CHECK (size_bytes > 0),
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL
);
CREATE INDEX request_photos_request_idx ON request_photos (request_id, created_at);
