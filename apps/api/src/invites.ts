// روابط الدعوة (القرار ٦٦، docs/plans/launch-readiness.md البند ج١).
//  - رابط العميل: الإدارة تنشئه بمصدر («الشريك، الموجة ١»)، والشريك يرسله للمالك بنفسه.
//  - رابط المزوّد: المصنع يرسله لمزوّده («جب مزوّدك معك»)، أو الإدارة للمزوّدين الأساسيين.
// الحساب الجديد اللي يدخل من الرابط ينحفظ عليه الرابط مرة وحدة (users.invite_link_id)،
// ومنه نحسب: كم انفتح، وكم سجّل، وكم بدأ (العميل رفع أول طلب، والمزوّد توثّق).
// الرابط ما يعطي أي استثناء: المزوّد يمر على نفس التوثيق، والعميل يكمّل بياناته عادي.
import { randomInt } from "node:crypto";
import type { InviteCounts, InviteKind } from "@mazood/shared";
import type { Db } from "./db.ts";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** رمز عشوائي ١٠ أحرف (بدون الأحرف اللي تتشابه مثل O و0 و l و1). */
export function generateInviteCode(length = 10): string {
  let s = "";
  for (let i = 0; i < length; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

export type InviteLinkRow = {
  id: string;
  code: string;
  kind: InviteKind;
  source: string;
  factory_id: string | null;
  created_at: Date;
  revoked_at: Date | null;
  opens: number;
};

/** الرابط الفعّال (مو موقوف) بالرمز، أو null. */
export async function activeInvite(db: Db, code: string): Promise<InviteLinkRow | null> {
  const rows = await db.query<InviteLinkRow>("SELECT * FROM invite_links WHERE code = $1 AND revoked_at IS NULL", [code]);
  return rows[0] ?? null;
}

/** نوع الحساب اللي ينفتح من الرابط. */
export const roleForInvite = (kind: InviteKind): "factory" | "provider" => (kind === "provider" ? "provider" : "factory");

/** ينشئ رابط برمز جديد. لو صار تصادم في الرمز (نادر جدًا) يعيد المحاولة. */
export async function createInvite(db: Db, input: { kind: InviteKind; source: string; createdBy: string; factoryId?: string | null }): Promise<InviteLinkRow> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const rows = await db.query<InviteLinkRow>(
      `INSERT INTO invite_links (code, kind, source, created_by, factory_id) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (code) DO NOTHING RETURNING *`,
      [generateInviteCode(), input.kind, input.source, input.createdBy, input.factoryId ?? null],
    );
    if (rows[0]) return rows[0];
  }
  throw new Error("invite_code_collision");
}

/** أرقام كل رابط: سجّل، وبدأ. (انفتح محفوظة في الجدول نفسه.) */
export async function inviteCounts(db: Db, ids: string[]): Promise<Map<string, Omit<InviteCounts, "opens">>> {
  const out = new Map<string, Omit<InviteCounts, "opens">>();
  if (ids.length === 0) return out;
  const rows = await db.query<{ id: string; signups: number; activated: number }>(
    `SELECT l.id,
            count(u.id)::int AS signups,
            count(u.id) FILTER (WHERE
              (l.kind = 'customer' AND EXISTS (
                 SELECT 1 FROM factory_members fm JOIN requests r ON r.factory_id = fm.factory_id WHERE fm.user_id = u.id))
              OR (l.kind = 'provider' AND EXISTS (
                 SELECT 1 FROM providers p WHERE p.user_id = u.id AND p.status = 'verified'))
            )::int AS activated
       FROM invite_links l
       LEFT JOIN users u ON u.invite_link_id = l.id
      WHERE l.id = ANY($1::uuid[])
      GROUP BY l.id`,
    [ids],
  );
  for (const r of rows) out.set(r.id, { signups: r.signups, activated: r.activated });
  return out;
}

/** شكل الرابط في الردود. */
export function inviteView(l: InviteLinkRow, counts: Omit<InviteCounts, "opens"> | undefined, factoryName: string | null = null) {
  return {
    id: l.id,
    code: l.code,
    kind: l.kind,
    source: l.source,
    fromFactory: factoryName,
    createdAt: new Date(l.created_at).toISOString(),
    revokedAt: l.revoked_at ? new Date(l.revoked_at).toISOString() : null,
    counts: { opens: l.opens, signups: counts?.signups ?? 0, activated: counts?.activated ?? 0 },
  };
}
