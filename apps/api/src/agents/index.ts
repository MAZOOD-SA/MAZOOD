// مدخل وحدة الوكلاء. التفاصيل في docs/architecture.md (قسم «الوكلاء») وdocs/plans/ai-native.md.
import type { Config } from "../config.ts";
import { anthropicProvider, type ModelProvider } from "./model.ts";

export * from "./model.ts";
export { runAgent, type AgentDeps, type AgentSpec } from "./run.ts";
export { redactPersonalData } from "./redact.ts";
export { budgetStatus } from "./budget.ts";

/** الخدمة حسب الإعدادات. بدون مفتاح = null، والوكلاء ترجع not_configured والمنصة تكمّل يدوي. */
export function providerFromConfig(config: Config): ModelProvider | null {
  if (config.aiProvider === "anthropic" && config.anthropicApiKey) return anthropicProvider(config.anthropicApiKey);
  return null;
}
