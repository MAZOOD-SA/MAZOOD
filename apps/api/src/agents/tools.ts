// أدوات الوكلاء: الأشياء اللي يقدر الوكيل يسويها، كلها بصلاحيات المستخدم اللي يخدمه بالضبط.
//
// قاعدة ثابتة (القرار ٦٤): الأداة نوعين بس:
//   - read: تقرأ بيانات يقدر المستخدم نفسه يشوفها.
//   - draft: تجهّز اقتراح (بطاقة طلب، مسودة عرض) وما تغيّر أي شي في القاعدة.
// ما فيه نوع ثالث. الأزرار اللي ما ترجع (إرسال الطلب، واعتماد العرض، والقبول، والإلغاء، والاسترجاع،
// والتوثيق) تبقى مسارات عادية يضغطها الإنسان، وما تنعرض للوكيل أبدًا.
import { CATEGORY_TYPES } from "@mazood/shared";
import { z, type ZodType } from "zod";
import type { SessionUser } from "../auth.ts";
import type { Db } from "../db.ts";
import { ApiError } from "../errors.ts";

export type ToolKind = "read" | "draft";

export type AgentTool<I, O> = {
  name: string;
  /** وصف للنموذج: وش تسوي الأداة ومتى يستخدمها. */
  description: string;
  kind: ToolKind;
  input: ZodType<I>;
  jsonSchema: Record<string, unknown>;
  /** مين يقدر يستخدمها. نفس قاعدة مسارات الخادم (http.ts): الصلاحية من الجلسة، مو من الواجهة. */
  allowed(user: SessionUser): boolean;
  run(db: Db, user: SessionUser, input: I): Promise<O>;
};

const TOOL_NAME = /^[a-z][a-z_]{1,63}$/;

export function defineTool<I, O>(tool: AgentTool<I, O>): AgentTool<I, O> {
  if (!TOOL_NAME.test(tool.name)) throw new Error(`اسم أداة غير صالح: ${tool.name}`);
  // حماية وقت التشغيل فوق النوع: لو أحد حاول يضيف أداة بنوع ثاني (مثل commit)، الخادم ما يشتغل.
  if (tool.kind !== "read" && tool.kind !== "draft") throw new Error(`نوع أداة ممنوع: ${String(tool.kind)}`);
  return tool;
}

export type ToolRegistry = Map<string, AgentTool<unknown, unknown>>;

export function createRegistry(tools: AgentTool<never, unknown>[]): ToolRegistry {
  const reg: ToolRegistry = new Map();
  for (const t of tools) {
    if (reg.has(t.name)) throw new Error(`أداة مكررة: ${t.name}`);
    reg.set(t.name, defineTool(t as unknown as AgentTool<unknown, unknown>));
  }
  return reg;
}

/** الأدوات اللي يشوفها النموذج لمستخدم معيّن: بس اللي مسموح له فيها. */
export function toolsFor(reg: ToolRegistry, user: SessionUser) {
  return [...reg.values()].filter((t) => t.allowed(user)).map((t) => ({ name: t.name, description: t.description, input_schema: t.jsonSchema }));
}

/**
 * ينفّذ أداة طلبها النموذج. الاسم والمدخلات جاية من النموذج، فنعاملها كمدخلات مستخدم:
 * نتأكد إن الأداة موجودة، وإن المستخدم مسموح له، وإن المدخلات سليمة.
 */
export async function callTool(reg: ToolRegistry, db: Db, user: SessionUser, name: string, rawInput: unknown): Promise<unknown> {
  const tool = reg.get(name);
  if (!tool) throw new ApiError(404, "tool_not_found");
  if (!tool.allowed(user)) throw new ApiError(403, "forbidden");
  const parsed = tool.input.safeParse(rawInput);
  if (!parsed.success) throw new ApiError(400, "validation");
  return tool.run(db, user, parsed.data);
}

// ───────── الأدوات الأولى ─────────

/** الأقسام والأنواع المتاحة. أي مستخدم داخل. */
export const listCategoriesTool = defineTool({
  name: "list_categories",
  description: "يرجّع أقسام مزوّد السبعة وأنواع كل قسم (معرّفات). استخدمه قبل ما تقترح قسم أو نوع.",
  kind: "read",
  input: z.object({}).strict(),
  jsonSchema: { type: "object", properties: {}, additionalProperties: false },
  allowed: () => true,
  run: async () => CATEGORY_TYPES,
});

/**
 * آخر طلبات العميل نفسه: يفيد «اطلب مرة ثانية» والطلبات المتكررة.
 * بس العميل (منشأة أو فرد)، وبس طلبات منشأته. ما يرجّع أسماء ولا أرقام المزوّدين.
 */
export const myRecentRequestsTool = defineTool({
  name: "my_recent_requests",
  description: "آخر طلبات العميل الحالي (القسم، والنوع، والوصف، والحالة). للعميل بس.",
  kind: "read",
  input: z.object({ limit: z.number().int().min(1).max(10).default(5) }).strict(),
  jsonSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 10 } }, additionalProperties: false },
  allowed: (u) => u.role === "factory" && !!u.factoryId && !!u.factoryRole,
  run: async (db, user, input) =>
    db.query<{ id: string; category: string; type_id: string; details: string; status: string; created_at: Date }>(
      "SELECT id, category, type_id, details, status, created_at FROM requests WHERE factory_id=$1 ORDER BY created_at DESC LIMIT $2",
      [user.factoryId, input.limit],
    ),
});

export const DEFAULT_TOOLS = createRegistry([listCategoriesTool, myRecentRequestsTool] as AgentTool<never, unknown>[]);
