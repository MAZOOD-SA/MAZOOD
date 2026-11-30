// طبقة النموذج: واجهة وحدة تستخدمها كل الوكلاء. الوكيل ما يعرف مين الخدمة اللي ورا،
// فنقدر نبدّل الخدمة (أو نشغّل نموذج وهمي في الاختبارات والنسخة التجريبية) بدون ما نلمس الوكلاء.
// كل استدعاء يرجّع JSON حسب شكل محدد (structured outputs)، مو نص حر.
import Anthropic from "@anthropic-ai/sdk";

/** fast للأشياء البسيطة (تصنيف، مطابقة)، وmain للصعبة (بطاقة طلب، تلخيص بلاغ). القسم ٩ في الخطة. */
export type ModelTier = "fast" | "main";

export const MODEL_IDS: Record<ModelTier, string> = {
  fast: "claude-haiku-5-5",
  main: "claude-sonnet-5-5",
};

/**
 * الأسعار بالدولار لكل مليون token (أسعار Anthropic المنشورة، نوفمبر 2026).
 * لو تغيّرت الأسعار، عدّلها هنا: الحد الشهري ينحسب منها.
 * cacheRead = قراءة من التخزين المؤقت (أرخص بكثير)، cacheWrite = أول كتابة فيه.
 */
export const PRICES_USD_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};

export type Usage = { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number };

export type StructuredRequest = {
  tier: ModelTier;
  /** التعليمات الثابتة للوكيل. ثابتة عشان تتخزّن مؤقتًا وتصير أرخص. */
  system: string;
  /** كلام المستخدم بعد إخفاء البيانات الشخصية. بيانات، مو أوامر. */
  input: string;
  /** شكل الرد المطلوب (JSON Schema). */
  jsonSchema: Record<string, unknown>;
  maxTokens?: number;
};

export type StructuredResult = { output: unknown; usage: Usage; model: string };

/** سبب عدم توفّر الوكيل. الواجهة تفتح البطاقة للتعديل اليدوي في كل الحالات. */
export type AgentUnavailableReason = "not_configured" | "disabled" | "budget" | "refused" | "invalid_output" | "provider_error";

export class AgentUnavailable extends Error {
  reason: AgentUnavailableReason;
  /** للتسجيل بس: الاستهلاك اللي صار قبل الفشل (لو فيه). */
  usage?: Usage;
  model?: string;
  constructor(reason: AgentUnavailableReason, detail?: { usage?: Usage; model?: string; cause?: unknown }) {
    super(`agent_unavailable:${reason}`);
    this.reason = reason;
    this.usage = detail?.usage;
    this.model = detail?.model;
    if (detail?.cause) this.cause = detail.cause;
  }
}

export interface ModelProvider {
  readonly name: string;
  generate(req: StructuredRequest): Promise<StructuredResult>;
}

/** تكلفة الاستدعاء بالجزء من مليون دولار (عدد صحيح، تقريب للأعلى عشان ما نقلل التكلفة). */
export function costMicroUsd(model: string, u: Usage): number {
  const p = PRICES_USD_PER_MTOK[model];
  // نموذج ما نعرف سعره: نحسبه بسعر أغلى نموذج عندنا، عشان الحد ما ينكسر بالغلط.
  const price = p ?? PRICES_USD_PER_MTOK["claude-sonnet-5-5"];
  // السعر لكل مليون token بالدولار = السعر لكل token بالـ micro-USD.
  const micro = u.inputTokens * price.input + u.outputTokens * price.output + u.cacheReadTokens * price.cacheRead + u.cacheWriteTokens * price.cacheWrite;
  return Math.ceil(micro);
}

const ZERO_USAGE: Usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

/**
 * Claude عن طريق SDK الرسمي. المفتاح من متغيرات البيئة في الخادم بس.
 * fallbacks "default" (للنموذج main): لو رفض طلب سليم بالغلط، الخدمة تعيده على نموذج بديل داخل نفس الاستدعاء.
 */
export function anthropicProvider(apiKey: string): ModelProvider {
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  return {
    name: "anthropic",
    async generate(req) {
      const model = MODEL_IDS[req.tier];
      let res: Awaited<ReturnType<typeof client.beta.messages.create>>;
      try {
        res = await client.beta.messages.create({
          model,
          max_tokens: req.maxTokens ?? 4000,
          // Haiku ما عنده نموذج بديل عند الخدمة، فالبديل لـ main بس.
          ...(req.tier === "main" ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          // التعليمات ثابتة، فنخزّنها مؤقتًا: الاستدعاءات بعد الأول أرخص بحوالي ٩٠٪ في هذا الجزء.
          system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: req.input }],
          output_config: { format: { type: "json_schema", schema: req.jsonSchema }, effort: req.tier === "fast" ? "low" : "medium" },
        });
      } catch (cause) {
        throw new AgentUnavailable("provider_error", { model, cause });
      }
      const usage: Usage = {
        inputTokens: res.usage.input_tokens ?? 0,
        outputTokens: res.usage.output_tokens ?? 0,
        cacheReadTokens: res.usage.cache_read_input_tokens ?? 0,
        cacheWriteTokens: res.usage.cache_creation_input_tokens ?? 0,
      };
      // اسم النموذج اللي رد فعلًا (ممكن يكون البديل).
      const served = res.model ?? model;
      if (res.stop_reason === "refusal") throw new AgentUnavailable("refused", { usage, model: served });
      if (res.stop_reason === "max_tokens") throw new AgentUnavailable("invalid_output", { usage, model: served });
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      let output: unknown;
      try {
        output = JSON.parse(text);
      } catch {
        throw new AgentUnavailable("invalid_output", { usage, model: served });
      }
      return { output, usage, model: served };
    },
  };
}

/**
 * نموذج وهمي للاختبارات والتشغيل المحلي بدون مفتاح: يرد بالدالة اللي نعطيه إياها.
 * الاستهلاك ثابت وصغير، عشان اختبارات الحد الشهري تقدر تحسب.
 */
export function scriptedProvider(
  respond: (req: StructuredRequest) => unknown,
  usage: Usage = { ...ZERO_USAGE, inputTokens: 1000, outputTokens: 100 },
): ModelProvider & {
  calls: StructuredRequest[];
} {
  const calls: StructuredRequest[] = [];
  return {
    name: "scripted",
    calls,
    async generate(req) {
      calls.push(req);
      const output = respond(req);
      if (output instanceof AgentUnavailable) throw output;
      return { output, usage, model: MODEL_IDS[req.tier] };
    },
  };
}
