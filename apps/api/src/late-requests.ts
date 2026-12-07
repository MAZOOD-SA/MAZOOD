// تنبيه الفريق لما يتأخر أول عرض (القرار ٦٩، docs/plans/launch-readiness.md البند ج٤).
// وعد الموجة ١: «لو ما وصلك عرض خلال ساعتين في وقت الدوام، نتصل فيك بأنفسنا».
// فالطلب اللي عدّت عليه firstOfferAlertMinutes دقيقة دوام بدون أي عرض ينبلّغ عنه الفريق مرة وحدة
// (صلاحية requests.followup)، ويطلع في قائمة «تنتظر أول عرض» في اللوحة لين يوصل عرض أو يقفل الطلب.
// مين يتصل وفي أي ساعات: قرار المالك (أ١ البند ٥). الساعات من الإعدادات.
import { addWorkingMinutes, type StaffRole } from "@mazood/shared";
import type { Db } from "./db.ts";
import { permissionMap } from "./http.ts";
import { notify } from "./notify.ts";
import { titleOf } from "./reminders.ts";
import { getSettings } from "./settings.ts";

export type LateRequest = {
  id: string;
  category: string;
  typeId: string;
  details: string;
  factoryId: string;
  factoryName: string | null;
  createdAt: string;
  lateSince: string;
};

/** الطلبات المفتوحة اللي ما جاها أي عرض، وعدّت مدة الدوام عليها. الأقدم أول. */
export async function lateRequests(db: Db, now: Date): Promise<LateRequest[]> {
  const s = await getSettings(db);
  if (s.firstOfferAlertMinutes === 0) return [];
  // إعداد غلط (البداية بعد النهاية): نحسب اليوم كله دوام بدل ما يوقف التنبيه.
  const [start, end] = s.workStartHour < s.workEndHour ? [s.workStartHour, s.workEndHour] : [0, 24];
  const rows = await db.query<{ id: string; category: string; type_id: string; details: string; factory_id: string; name: string | null; created_at: Date }>(
    `SELECT r.id, r.category, r.type_id, r.details, r.factory_id, f.name, r.created_at
       FROM requests r JOIN factories f ON f.id = r.factory_id
      WHERE r.status = 'awaiting_offers' AND r.expires_at > $1
        AND NOT EXISTS (SELECT 1 FROM offers o WHERE o.request_id = r.id)
      ORDER BY r.created_at
      LIMIT 500`,
    [now],
  );
  const out: LateRequest[] = [];
  for (const r of rows) {
    const due = addWorkingMinutes(new Date(r.created_at), s.firstOfferAlertMinutes, start, end);
    if (due > now) continue;
    out.push({
      id: r.id,
      category: r.category,
      typeId: r.type_id,
      details: r.details,
      factoryId: r.factory_id,
      factoryName: r.name,
      createdAt: new Date(r.created_at).toISOString(),
      lateSince: due.toISOString(),
    });
  }
  return out;
}

/** موظفين الإدارة الفعّالين اللي عندهم الصلاحية (بعد تعديلات المالك). */
export async function followupStaff(db: Db): Promise<string[]> {
  const map = await permissionMap(db);
  const roles = map["requests.followup"] as readonly StaffRole[];
  const rows = await db.query<{ user_id: string }>("SELECT user_id FROM staff WHERE active AND role = ANY($1::text[])", [roles as string[]]);
  return rows.map((r) => r.user_id);
}

/**
 * طلب باشتراطات ما يغطيها أي مزوّد (القرار ٧٤): ينبَّه الفريق فورًا، مرة وحدة للطلب، عشان يدوّر مزوّد
 * أو يتصل بالعميل. ما ننتظر ساعتين لأن الطلب ما راح يوصل لأحد.
 */
export async function alertUncoveredRequest(db: Db, requestId: string, now: Date): Promise<void> {
  const [r] = await db.query<{ details: string }>("SELECT details FROM requests WHERE id=$1", [requestId]);
  if (!r) return;
  await notify(
    db,
    await followupStaff(db),
    "request_uncovered",
    { title: titleOf(r.details), link: { screen: "admin_late" } },
    now,
    `request_uncovered:${requestId}`,
  );
}

/** المهمة الدورية: ينبّه الفريق عن كل طلب متأخر مرة وحدة (dedupe بالطلب). يرجّع كم طلب. */
export async function alertLateRequests(db: Db, now: Date): Promise<number> {
  const late = await lateRequests(db, now);
  if (!late.length) return 0;
  const staff = await followupStaff(db);
  for (const r of late) {
    await notify(db, staff, "first_offer_late", { title: titleOf(r.details), link: { screen: "admin_late" } }, now, `first_offer_late:${r.id}`);
  }
  return late.length;
}
