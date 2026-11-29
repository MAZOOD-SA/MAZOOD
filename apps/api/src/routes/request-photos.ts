// مسارات صور الطلب (القرار ٦٢). القواعد في ../request-photos.ts.
import { UPLOAD_MAX_BYTES, uuidSchema } from "@mazood/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Db } from "../db.ts";
import { ApiError } from "../errors.ts";
import { verifyRequestPhotoLink } from "../files.ts";
import type { Ctx, Guards } from "../http.ts";
import { stripImageMetadata } from "../image-clean.ts";
import { requireActiveProvider } from "../provider-access.ts";
import { addRequestPhoto, removeRequestPhoto, staffMayViewDisputeFiles } from "../request-photos.ts";
import { audit } from "../audit.ts";
import { getSettings } from "../settings.ts";
import { sniffMime } from "../storage.ts";
import { uuidParam } from "./execution.ts";
import { factoryRequestView } from "./factory.ts";
import { openRequestsFor } from "./offers.ts";

/**
 * يقرا صورة وحدة من طلب multipart: النوع من المحتوى (JPEG أو PNG بس)، ثم ينظّفها من البيانات الوصفية.
 * الصورة اللي ما تنظف (ملف مكسور أو مو صورة فعلًا) ترجع «نوع غير مسموح»، وما تنحفظ.
 */
export async function readCleanImage(req: FastifyRequest): Promise<{ bytes: Buffer; mime: "image/jpeg" | "image/png" }> {
  let file: Buffer | null = null;
  for await (const part of req.parts({ limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 2 } })) {
    if (part.type === "file") {
      file = await part.toBuffer();
      if (part.file.truncated) throw new ApiError(413, "file_too_large");
    }
  }
  if (!file || file.length === 0) throw new ApiError(400, "file_required");
  const mime = sniffMime(file);
  if (mime !== "image/jpeg" && mime !== "image/png") throw new ApiError(415, "file_type_not_allowed");
  const bytes = stripImageMetadata(file, mime);
  if (!bytes) throw new ApiError(415, "file_type_not_allowed");
  return { bytes, mime };
}

/**
 * هل هذا المستخدم يقدر يشوف صور هذا الطلب الحين؟
 * موظف فعّال في المنشأة صاحبة الطلب، أو المزوّد المنفّذ (طلب منفّذ ما اعتذر عنه)،
 * أو مزوّد موثّق فعّال الطلب يطلع له في قائمة الطلبات المفتوحة (نفس قاعدة رؤية الطلب نفسه).
 */
export async function canViewRequestPhotos(db: Db, userId: string, requestId: string, now: Date): Promise<boolean> {
  const direct = await db.query(
    `SELECT 1 FROM requests r
      WHERE r.id=$2 AND (
        EXISTS (SELECT 1 FROM factory_members fm WHERE fm.factory_id=r.factory_id AND fm.user_id=$1 AND fm.active)
        OR EXISTS (SELECT 1 FROM orders o JOIN providers p ON p.id=o.provider_id
                    WHERE o.request_id=r.id AND p.user_id=$1 AND o.state <> 'withdrawn')
      )`,
    [userId, requestId],
  );
  if (direct.length > 0) return true;
  let provider;
  try {
    provider = await requireActiveProvider(db, userId, now);
  } catch {
    return false;
  }
  const { maxOffersPerRequest } = await getSettings(db);
  return (await openRequestsFor(db, provider, now, maxOffersPerRequest, { id: requestId })).length > 0;
}

export function requestPhotoRoutes(app: FastifyInstance, ctx: Ctx, g: Guards) {
  const { db } = ctx;

  // رفع صورة للطلب (ملف واحد في كل طلب). يرجّع تفاصيل الطلب كاملة بعد الإضافة.
  app.post("/v1/requests/:id/photos", async (req, reply) => {
    const { user, factoryId } = await g.requireFactory(req);
    const id = uuidParam(req, "id");
    const image = await readCleanImage(req);
    await addRequestPhoto(db, ctx.storage, user, factoryId, id, image, ctx.now());
    return reply.status(201).send(await factoryRequestView(ctx, factoryId, id, user.id));
  });

  app.post("/v1/requests/:id/photos/:photoId/remove", async (req) => {
    const { user, factoryId } = await g.requireFactory(req);
    const id = uuidParam(req, "id");
    const photoId = uuidParam(req, "photoId");
    await removeRequestPhoto(db, ctx.storage, user, factoryId, id, photoId, ctx.now());
    return factoryRequestView(ctx, factoryId, id, user.id);
  });

  // فتح صورة برابط مؤقت. ما يحتاج جلسة (الرابط موقّع)، بس نتأكد إن صاحب الرابط لسا له حق يشوف الطلب.
  app.get("/v1/request-photos/:id", async (req, reply) => {
    const id = uuidParam(req, "id");
    const now = ctx.now();
    const by = verifyRequestPhotoLink(ctx.config.authSecret, id, req.query as Record<string, string>, now);
    if (!by || !uuidSchema.safeParse(by).success) throw new ApiError(403, "link_invalid_or_expired");
    const [row] = await db.query<{ storage_key: string; mime_type: string; request_id: string }>(
      "SELECT storage_key, mime_type, request_id FROM request_photos WHERE id=$1",
      [id],
    );
    if (!row) throw new ApiError(403, "link_invalid_or_expired");
    if (!(await canViewRequestPhotos(db, by, row.request_id, now))) {
      // موظف الإدارة: بس لطلب عليه بلاغ، وكل فتح ينكتب في السجل (القرار ٦٣).
      if (!(await staffMayViewDisputeFiles(db, by, row.request_id))) throw new ApiError(403, "link_invalid_or_expired");
      await audit(db, { id: by, role: "staff" }, "dispute.request_photo_viewed", { type: "request", id: row.request_id }, { photoId: id });
    }
    const bytes = await ctx.storage.get(row.storage_key);
    if (!bytes) throw new ApiError(404, "not_found");
    return reply
      .header("content-type", row.mime_type)
      .header("content-disposition", `inline; filename="photo.${row.mime_type === "image/png" ? "png" : "jpg"}"`)
      .header("cache-control", "private, no-store")
      .header("content-security-policy", "sandbox; default-src 'none'; img-src 'self'")
      .send(bytes);
  });
}
