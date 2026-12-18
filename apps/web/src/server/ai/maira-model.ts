import type { OpenAiJsonConfig } from "./openai-json-core";

// Only escalate a compound comparison. Do not override a custom deployment.
// Keep routine questions, formatting and follow-up turns on the base model.
export function mairaModel<T extends OpenAiJsonConfig>(base: T, text: string): T {
  if (base.model !== "gpt-6-luna" || base.baseUrl !== "https://api.openai.com/v1") return base;
  const normalized = text.toLocaleLowerCase("tr-TR");
  const comparison = /alternatif|karşılaştır|kıyasla|mukayese/.test(normalized);
  const constraints = [/teslim|termin/, /maliyet|bütçe|fiyat/, /ölçü|ebat|malzeme|gram|adet/];
  if (!comparison || constraints.filter(pattern => pattern.test(normalized)).length < 2) return base;
  return { ...base, model: "gpt-6.1-terra", reasoningEffort: "low" };
}
