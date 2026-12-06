import "server-only";

import { buildRuleQuestionPlan, type RuleQuestionPlan } from "@/lib/request-composer/v2/question-plan";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

import { AiToolUnavailable } from "./openai-json-core";
import { editQuestionsWith, type QuestionEdit } from "./question-editor-core";

/**
 * SORU EDİTÖRÜ, SUNUCU TARAFI (kurucu, 2026-12-06). Plan sunucuda, kişinin
 * cümlesinden kurulur; istemciden soru listesi okunmaz. Aynı cümle bir kez
 * düzenlenir (bellek önbelleği) ve günlük çağrı tavanlıdır; tavan dolunca
 * kural planı olduğu gibi döner. `TALEPO_AI_QUESTION_EDITOR_ENABLED=false`
 * yalnız bu düzenlemeyi kapatır.
 */
const DAILY_CAP = Number(process.env.TALEPO_AI_QUESTION_EDITOR_DAILY_CAP ?? "2000") || 2000;
const CACHE_LIMIT = 2000;
const cache = new Map<string, { plan: RuleQuestionPlan; edit: QuestionEdit }>();
let day = "";
let callsToday = 0;

export function questionEditorEnabled(): boolean {
  const config = resolveEngineConfig();
  const switchOn = process.env.TALEPO_AI_QUESTION_EDITOR_ENABLED?.trim().toLowerCase() !== "false";
  return switchOn && config.enabled && config.apiKey.length >= 10;
}

function spend(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    callsToday = 0;
  }
  if (callsToday >= DAILY_CAP) throw new AiToolUnavailable("disabled");
  callsToday += 1;
}

export async function editQuestionsForText(text: string): Promise<{ plan: RuleQuestionPlan; edit: QuestionEdit | null }> {
  const key = text.trim().toLocaleLowerCase("tr-TR").replace(/\s+/gu, " ").slice(0, 600);
  const cached = cache.get(key);
  if (cached) return cached;
  const plan = buildRuleQuestionPlan(text);
  if (!plan.categoryId || plan.required.length + plan.optional.length === 0) return { plan, edit: null };
  if (!questionEditorEnabled()) return { plan, edit: null };
  spend();
  const edit = await editQuestionsWith(resolveEngineConfig(), text, plan);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, { plan, edit });
  return { plan, edit };
}
