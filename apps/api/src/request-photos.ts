// صور مع الطلب (القرار ٦٢، docs/plans/request-photos.md).
//
// القواعد:
//  - صاحب الطلب (أي موظف فعّال في المنشأة) يضيف حتى REQUEST_PHOTOS_MAX صور ويحذفها، ما دام الطلب «مفتوح للعروض».
//    بعد قبول عرض أو الإلغاء أو الانتهاء: الصور تنقفل (ما تنضاف ولا تنحذف)، لأن المزوّد سعّر عليها.
//  - كل صورة تنظّف من البيانات الوصفية (موقع GPS وغيره) قبل الحفظ، في المسار (image-clean.ts).
//  - يشوفها: صاحب الطلب، والمزوّد الموثّق اللي يشوف الطلب في قائمته، والمزوّد المنفّذ بعد القبول.
//    والفحص يتكرر لحظة فتح الرابط، فالمزوّد اللي اعتذر أو طلع الطلب من أقسامه ما يفتحها.
import { randomUUID } from "node:crypto";
import { can, REQUEST_PHOTOS_MAX, type StaffRole } from "@mazood/shared";
import { audit } from "./audit.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { signRequestPhotoLink } from "./files.ts";
import { actorOf, permissionMap } from "./http.ts";
import type { SessionUser } from "./auth.ts";
import type { FileStorage } from "./storage.ts";

type Image = { bytes: Buffer; mime: "image/jpeg" | "image/png" };

/** الطلب مفتوح للإضافة والحذف؟ (مفتوح للعروض وما انتهت مدته). */
function editable(r: { status: string; expires_at: Date }, now: Date) {
  return r.status === "awaiting_offers" && new Date(r.expires_at) > now;
}

export async function addRequestPhoto(db: Db, storage: FileStorage, user: SessionUser, factoryId: string, requestId: string, image: Image, now: Date) {
  // نفحص قبل ما نحفظ الملف، عشان ما نخزّن ملفات ما لها مكان.
  const [pre] = await db.query<{ status: string; expires_at: Date; n: number }>(
    `SELECT r.status, r.expires_at, (SELECT count(*)::int FROM request_photos p WHERE p.request_id = r.id) AS n
       FROM requests r WHERE r.id=$1 AND r.factory_id=$2`,
    [requestId, factoryId],
  );
  if (!pre) throw new ApiError(404, "not_found");
  if (!editable(pre, now)) throw new ApiError(409, "photo_not_allowed");
  if (pre.n >= REQUEST_PHOTOS_MAX) throw new ApiError(409, "photos_limit", undefined, { max: REQUEST_PHOTOS_MAX });

  const key = randomUUID();
  await storage.put(key, image.bytes);
  try {
    return await db.tx(async (t) => {
      // نعيد الفحص بعد القفل (رفعين بنفس اللحظة، أو قبول عرض بنفس اللحظة).
      const [r] = await t.query<{ status: string; expires_at: Date }>("SELECT status, expires_at FROM requests WHERE id=$1 AND factory_id=$2 FOR UPDATE", [
        requestId,
        factoryId,
      ]);
      if (!r || !editable(r, now)) throw new ApiError(409, "photo_not_allowed");
      const [{ n }] = await t.query<{ n: number }>("SELECT count(*)::int AS n FROM request_photos WHERE request_id=$1", [requestId]);
      if (n >= REQUEST_PHOTOS_MAX) throw new ApiError(409, "photos_limit", undefined, { max: REQUEST_PHOTOS_MAX });
      const [ph] = await t.query<{ id: string }>(
        `INSERT INTO request_photos (request_id, storage_key, mime_type, size_bytes, uploaded_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [requestId, key, image.mime, image.bytes.length, user.id, now],
      );
      await audit(t, actorOf(user), "request.photo_added", { type: "request", id: requestId }, { photoId: ph.id });
      return { photoId: ph.id };
    });
  } catch (e) {
    // ما انحفظ في القاعدة: نشيل الملف عشان ما يبقى ملف يتيم في التخزين.
    await storage.remove(key).catch(() => {});
    throw e;
  }
}

export async function removeRequestPhoto(db: Db, storage: FileStorage, user: SessionUser, factoryId: string, requestId: string, photoId: string, now: Date) {
  const key = await db.tx(async (t) => {
    const [r] = await t.query<{ status: string; expires_at: Date }>("SELECT status, expires_at FROM requests WHERE id=$1 AND factory_id=$2 FOR UPDATE", [
      requestId,
      factoryId,
    ]);
    if (!r) throw new ApiError(404, "not_found");
    if (!editable(r, now)) throw new ApiError(409, "photo_not_allowed");
    const [ph] = await t.query<{ storage_key: string }>("DELETE FROM request_photos WHERE id=$1 AND request_id=$2 RETURNING storage_key", [photoId, requestId]);
    if (!ph) throw new ApiError(404, "not_found");
    await audit(t, actorOf(user), "request.photo_removed", { type: "request", id: requestId }, { photoId });
    return ph.storage_key;
  });
  // الحذف من التخزين بعد ما ينحذف من القاعدة. لو فشل، الملف يبقى بدون أي رابط يوصله.
  await storage.remove(key).catch(() => {});
}

/** صور الطلب بروابط مؤقتة باسم اللي يشوف. المسار اللي يناديها هو اللي يتأكد إنه له حق يشوف الطلب. */
export async function requestPhotosFor(db: Db, secret: string, requestId: string, viewerUserId: string, now: Date) {
  const rows = await db.query<{ id: string; created_at: Date }>("SELECT id, created_at FROM request_photos WHERE request_id=$1 ORDER BY created_at, id", [
    requestId,
  ]);
  return rows.map((p) => ({ id: p.id, createdAt: new Date(p.created_at).toISOString(), link: signRequestPhotoLink(secret, p.id, viewerUserId, now) }));
}

/**
 * موظف الإدارة يشوف صور الطلب وصور التنفيذ بس لما يكون على الطلب بلاغ، وعنده صلاحية disputes.manage (القرار ٦٣).
 * نفس قاعدة غرفة الصفقة: الإدارة ما تتفرّج على طلبات الناس بدون سبب. والمسار يسجّل كل فتح في سجل الإجراءات.
 */
export async function staffMayViewDisputeFiles(db: Db, userId: string, requestId: string): Promise<boolean> {
  const [st] = await db.query<{ role: StaffRole }>(
    "SELECT st.role FROM staff st JOIN users u ON u.id = st.user_id AND u.status = 'active' WHERE st.user_id=$1 AND st.active",
    [userId],
  );
  if (!st || !can(st.role, "disputes.manage", await permissionMap(db))) return false;
  const rows = await db.query("SELECT 1 FROM disputes WHERE request_id=$1 LIMIT 1", [requestId]);
  return rows.length > 0;
}
