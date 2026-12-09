// نقل ملكية المنصة **داخل المنصة** (المرحلة ٧، القرار ٧٨، docs/plans/phase-7.md القسم ب). للمالك بس.
//
// ١. المالك يكتب جوال المالك الجديد (لازم يكون موظف فعّال في اللوحة: يضيفه مدير عام أول)، ويختار وش يصير له هو بعد النقل
//    (مدير عام أو يتوقف)، ويأكّد برمز تحقق جديد على جواله.
// ٢. مهلة ٧٢ ساعة يقدر يلغي فيها، ويوصله تنبيه كل يوم. **ليش:** لو انسرق جوال المالك، ما أحد ينقل الملكية في دقيقة.
// ٣. بعد المهلة ينبلّغ المالك الجديد، ويأكّد برمز تحقق من جواله هو (خلال ٧ أيام، وإلا ينتهي الطلب).
// ٤. ينتقل الدور في عملية وحدة: القديم ينزل (أو يتوقف وتنقفل جلساته) ثم الجديد يصير مالك. وكل خطوة في السجل.
//
// الحسابات الخارجية (الاستضافة، والنطاق، والمتاجر) خطواتها يدوية في docs/owner-guide.md.
import { normalizeSaudiMobile, OWNER_TRANSFER_CONFIRM_DAYS, OWNER_TRANSFER_DELAY_HOURS, type OwnerTransferBody } from "@mazood/shared";
import { audit } from "./audit.ts";
import { verifyStepUp, type SessionUser } from "./auth.ts";
import type { Db } from "./db.ts";
import { ApiError } from "./errors.ts";
import { actorOf } from "./http.ts";
import { notify } from "./notify.ts";

const HOUR = 3600_000;

type TransferRow = {
  id: string;
  from_user: string;
  to_user: string;
  old_owner_after: "general_manager" | "inactive";
  status: "pending" | "cancelled" | "completed" | "expired";
  created_at: Date;
  confirmable_at: Date;
  expires_at: Date;
  last_reminder_at: Date | null;
  ready_notified_at: Date | null;
  to_name: string | null;
  from_name: string | null;
};

const SELECT = `SELECT t.*, tu.display_name AS to_name, fu.display_name AS from_name
  FROM owner_transfers t JOIN users tu ON tu.id = t.to_user JOIN users fu ON fu.id = t.from_user`;

function view(t: TransferRow) {
  return {
    id: t.id,
    status: t.status,
    toName: t.to_name,
    fromName: t.from_name,
    oldOwnerAfter: t.old_owner_after,
    createdAt: new Date(t.created_at).toISOString(),
    confirmableAt: new Date(t.confirmable_at).toISOString(),
    expiresAt: new Date(t.expires_at).toISOString(),
  };
}
export type OwnerTransferView = ReturnType<typeof view>;

export async function pendingTransfer(db: Db): Promise<OwnerTransferView | null> {
  const [t] = await db.query<TransferRow>(`${SELECT} WHERE t.status = 'pending' LIMIT 1`);
  return t ? view(t) : null;
}

/** للمالك الجديد: الطلب اللي ينتظره هو (لو فيه)، وهل صار يقدر يأكّد. */
export async function incomingTransfer(db: Db, userId: string, now: Date) {
  const [t] = await db.query<TransferRow>(`${SELECT} WHERE t.status = 'pending' AND t.to_user = $1 LIMIT 1`, [userId]);
  return t ? { ...view(t), canAccept: new Date(t.confirmable_at) <= now && now < new Date(t.expires_at) } : null;
}

export async function startTransfer(db: Db, secret: string, owner: SessionUser, body: OwnerTransferBody, now: Date) {
  const phone = normalizeSaudiMobile(body.newOwnerPhone);
  if (!phone) throw new ApiError(400, "phone_invalid");
  if (phone === owner.phone) throw new ApiError(400, "new_owner_self");
  const [target] = await db.query<{ id: string; name: string | null }>(
    `SELECT u.id, u.display_name AS name FROM users u JOIN staff s ON s.user_id = u.id
      WHERE u.phone = $1 AND u.status = 'active' AND u.role = 'staff' AND s.active`,
    [phone],
  );
  // نفس الرد لو الرقم مو موجود أو مو موظف: أضفه موظف أول من «الفريق».
  if (!target) throw new ApiError(400, "new_owner_not_staff");
  if (await pendingTransfer(db)) throw new ApiError(409, "transfer_pending");
  await verifyStepUp(db, secret, owner.phone, body.code, now);

  const confirmable = new Date(now.getTime() + OWNER_TRANSFER_DELAY_HOURS * HOUR);
  const expires = new Date(confirmable.getTime() + OWNER_TRANSFER_CONFIRM_DAYS * 24 * HOUR);
  const id = await db.tx(async (t) => {
    const [row] = await t.query<{ id: string }>(
      `INSERT INTO owner_transfers (from_user, to_user, old_owner_after, created_at, confirmable_at, expires_at, last_reminder_at)
       VALUES ($1,$2,$3,$4,$5,$6,$4) RETURNING id`,
      [owner.id, target.id, body.oldOwnerAfter, now, confirmable, expires],
    );
    await audit(
      t,
      actorOf(owner),
      "owner_transfer.requested",
      { type: "owner_transfer", id: row.id },
      { toUser: target.id, oldOwnerAfter: body.oldOwnerAfter },
    );
    await notify(
      t,
      [owner.id],
      "owner_transfer_pending",
      { title: target.name ?? "موظف", n: OWNER_TRANSFER_DELAY_HOURS, link: { screen: "owner_transfer" } },
      now,
      `owner_transfer:${row.id}:0`,
    );
    return row.id;
  });
  const [row] = await db.query<TransferRow>(`${SELECT} WHERE t.id = $1`, [id]);
  return view(row);
}

/** المالك يلغي (أي وقت قبل ما يأكّد الجديد). */
export async function cancelTransfer(db: Db, owner: SessionUser, now: Date) {
  await db.tx(async (t) => {
    const [row] = await t.query<TransferRow>("SELECT * FROM owner_transfers WHERE status='pending' AND from_user=$1 FOR UPDATE", [owner.id]);
    if (!row) throw new ApiError(404, "not_found");
    await t.query("UPDATE owner_transfers SET status='cancelled', finished_at=$2 WHERE id=$1", [row.id, now]);
    await audit(t, actorOf(owner), "owner_transfer.cancelled", { type: "owner_transfer", id: row.id });
    await notify(t, [row.from_user, row.to_user], "owner_transfer_cancelled", { link: { screen: "owner_transfer" } }, now);
  });
}

/** المالك الجديد يأكّد برمز من جواله، بعد المهلة. */
export async function acceptTransfer(db: Db, secret: string, user: SessionUser, code: string, now: Date) {
  const incoming = await incomingTransfer(db, user.id, now);
  if (!incoming) throw new ApiError(404, "not_found");
  if (!incoming.canAccept) throw new ApiError(409, "transfer_not_ready");
  await verifyStepUp(db, secret, user.phone, code, now);
  await db.tx(async (t) => {
    const [row] = await t.query<TransferRow>("SELECT * FROM owner_transfers WHERE id=$1 AND status='pending' FOR UPDATE", [incoming.id]);
    if (!row || now >= new Date(row.expires_at)) throw new ApiError(409, "transfer_not_ready");
    // المالك القديم لازم يكون لسا هو المالك الفعّال، والجديد لسا موظف فعّال.
    const [from] = await t.query("SELECT 1 FROM staff WHERE user_id=$1 AND active AND role='owner'", [row.from_user]);
    const [to] = await t.query("SELECT 1 FROM staff WHERE user_id=$1 AND active", [row.to_user]);
    if (!from || !to) throw new ApiError(409, "transfer_not_ready");
    // الترتيب مهم: فيه مالك واحد فعّال بس (staff_single_owner)، فالقديم ينزل أول.
    if (row.old_owner_after === "general_manager") {
      await t.query("UPDATE staff SET role='general_manager', updated_at=$2 WHERE user_id=$1", [row.from_user, now]);
    } else {
      await t.query("UPDATE staff SET active=false, updated_at=$2 WHERE user_id=$1", [row.from_user, now]);
      await t.query("UPDATE sessions SET revoked_at=$2 WHERE user_id=$1 AND revoked_at IS NULL", [row.from_user, now]);
    }
    await t.query("UPDATE staff SET role='owner', updated_at=$2 WHERE user_id=$1", [row.to_user, now]);
    await t.query("UPDATE owner_transfers SET status='completed', finished_at=$2 WHERE id=$1", [row.id, now]);
    await audit(
      t,
      actorOf(user),
      "owner_transfer.completed",
      { type: "owner_transfer", id: row.id },
      { fromUser: row.from_user, oldOwnerAfter: row.old_owner_after },
    );
    await notify(t, [row.from_user, row.to_user], "owner_transfer_done", { title: incoming.toName ?? "المالك الجديد" }, now);
  });
}

/**
 * المهمة الدورية: تذكير يومي للمالك خلال المهلة، وتنبيه المالك الجديد لما تخلص المهلة،
 * وإنهاء الطلب اللي ما أكّده الجديد في وقته.
 */
export async function ownerTransfersDue(db: Db, now: Date) {
  const rows = await db.query<TransferRow>(`${SELECT} WHERE t.status = 'pending'`);
  let changed = 0;
  for (const r of rows) {
    if (now >= new Date(r.expires_at)) {
      await db.tx(async (t) => {
        await t.query("UPDATE owner_transfers SET status='expired', finished_at=$2 WHERE id=$1 AND status='pending'", [r.id, now]);
        await audit(t, { id: null, role: "system" }, "owner_transfer.expired", { type: "owner_transfer", id: r.id });
        await notify(t, [r.from_user, r.to_user], "owner_transfer_cancelled", { link: { screen: "owner_transfer" } }, now);
      });
      changed++;
    } else if (now >= new Date(r.confirmable_at)) {
      if (!r.ready_notified_at) {
        await db.query("UPDATE owner_transfers SET ready_notified_at=$2 WHERE id=$1", [r.id, now]);
        await notify(db, [r.to_user], "owner_transfer_ready", { link: { screen: "owner_transfer" } }, now, `owner_transfer_ready:${r.id}`);
        changed++;
      }
    } else if (!r.last_reminder_at || now.getTime() - new Date(r.last_reminder_at).getTime() >= 24 * HOUR) {
      const hoursLeft = Math.ceil((new Date(r.confirmable_at).getTime() - now.getTime()) / HOUR);
      await db.query("UPDATE owner_transfers SET last_reminder_at=$2 WHERE id=$1", [r.id, now]);
      await notify(db, [r.from_user], "owner_transfer_pending", { title: r.to_name ?? "موظف", n: hoursLeft, link: { screen: "owner_transfer" } }, now);
      changed++;
    }
  }
  return changed;
}
