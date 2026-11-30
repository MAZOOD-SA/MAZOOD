// تشغيل وكيل: الطريق الوحيد اللي يمر منه أي استدعاء لخدمة الذكاء الاصطناعي.
// بالترتيب: الوكلاء شغالين؟ ← الحد الشهري ← إخفاء البيانات الشخصية ← الاستدعاء ← التحقق من شكل الرد ← السجل.
// أي فشل يرجع AgentUnavailable، والمسار اللي استدعى الوكيل يفتح البطاقة للتعديل اليدوي (ولا مرة طريق مسدود).
import type { ZodType } from "zod";
import type { Db } from "../db.ts";
import { getSettings } from "../settings.ts";
import { budgetStatus, recordBudgetAlerts } from "./budget.ts";
import { AgentUnavailable, costMicroUsd, MODEL_IDS, type ModelProvider, type ModelTier, type Usage } from "./model.ts";
import { redactPersonalData } from "./redact.ts";

export type AgentDeps = { db: Db; provider: ModelProvider | null; now: () => Date };

export type AgentSpec<T> = {
  /** اسم الوكيل في السجل، مثل request_classifier. */
  agent: string;
  tier: ModelTier;
  system: string;
  jsonSchema: Record<string, unknown>;
  /** التحقق الأخير من الرد. الرد اللي ما يطابق يتعامل كأنه فشل. */
  schema: ZodType<T>;
  maxTokens?: number;
};

export type AgentRun<T> = { output: T; model: string; usage: Usage; redactions: number };

/** يغلّف كلام المستخدم بوسوم، والتعليمات تقول إن اللي داخلها بيانات بس (حماية من prompt injection). */
export function wrapUserText(text: string): string {
  // نشيل أي وسم بنفس الاسم كتبه المستخدم، عشان ما يقفل الوسم بنفسه ويكتب تعليمات بعده.
  const clean = text.replace(/<\/?user_text>/gi, "");
  return `<user_text>\n${clean}\n</user_text>`;
}

export async function runAgent<T>(deps: AgentDeps, spec: AgentSpec<T>, opts: { userText: string; onBehalfOf: string | null }): Promise<AgentRun<T>> {
  const { db, provider } = deps;
  const now = deps.now();
  if (!provider) throw new AgentUnavailable("not_configured");

  const { ai } = await getSettings(db);
  if (!ai.enabled) throw new AgentUnavailable("disabled");
  const budget = await budgetStatus(db, ai.monthlyCapHalalas, now);
  if (!budget.allowed) throw new AgentUnavailable("budget");

  const { text, found } = redactPersonalData(opts.userText);
  const started = Date.now();
  let status: "ok" | "invalid_output" | "refused" | "error" = "ok";
  let model = MODEL_IDS[spec.tier];
  let usage: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

  try {
    const res = await provider.generate({
      tier: spec.tier,
      system: spec.system,
      input: wrapUserText(text),
      jsonSchema: spec.jsonSchema,
      maxTokens: spec.maxTokens,
    });
    model = res.model;
    usage = res.usage;
    const parsed = spec.schema.safeParse(res.output);
    if (!parsed.success) {
      status = "invalid_output";
      throw new AgentUnavailable("invalid_output", { usage, model });
    }
    return { output: parsed.data, model, usage, redactions: found.length };
  } catch (e) {
    const err = e instanceof AgentUnavailable ? e : new AgentUnavailable("provider_error", { cause: e });
    if (status === "ok") status = err.reason === "refused" ? "refused" : err.reason === "invalid_output" ? "invalid_output" : "error";
    if (err.usage) usage = err.usage;
    if (err.model) model = err.model;
    throw err;
  } finally {
    // السجل ينكتب في كل الحالات، حتى الفشل: الاستهلاك صار ويتحسب على الحد.
    await db.query(
      `INSERT INTO ai_calls (at, agent, on_behalf_of, model, status, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd, redactions, duration_ms)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        now,
        spec.agent,
        opts.onBehalfOf,
        model,
        status,
        usage.inputTokens,
        usage.outputTokens,
        usage.cacheReadTokens,
        usage.cacheWriteTokens,
        costMicroUsd(model, usage),
        found.length,
        Math.max(0, Date.now() - started),
      ],
    );
    await recordBudgetAlerts(db, ai.monthlyCapHalalas, now);
  }
}
