import { createHash } from "node:crypto";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import type { AdvisorInput } from "@/lib/maira/advisor";
import { stripContactInfo } from "@/lib/membership/contact-filter";
import { getBuiltInCategoryById } from "@/lib/request-category-engine";
import { trustedQuestionContext } from "@/server/request-understanding/engine/question-context";

function string(raw: unknown, max: number) {
  if (typeof raw !== "string" || raw.length > max) return "";
  return stripContactInfo(raw).trim();
}
export function parseConsultation(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { id, maxCost, input: raw } = value as Record<string, unknown>;
  if (typeof id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ||
    (maxCost !== MAIRA_COSTS.request && maxCost !== 0) || !raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  const text = string(body.text, 2000);
  const category = getBuiltInCategoryById(string(body.category, 80))?.id;
  if (!category || text.length < 3 || trustedQuestionContext(text, category).blocked) return null;
  const answers: AdvisorInput["answers"] = [];
  if (!Array.isArray(body.answers) || body.answers.length > 40) return null;
  for (const a of body.answers) {
    const question = string(a?.question, 300), answer = string(a?.answer, 1000);
    if (question && answer) answers.push({ question, answer });
  }
  const input: AdvisorInput = {
    text, category, answers, details: string(body.details, 4800),
    city: string(body.city, 100), district: string(body.district, 100),
    product: string(body.product, 180), quantity: string(body.quantity, 100),
    delivery: string(body.delivery, 140), budget: string(body.budget, 140),
  };
  return { id, maxCost, input };
}

// The wallet lock and the unique AiUsage primary key cover different processes.
// No request content, budget or advice goes into credit history.
export function consultationId(userId: string, id: string) {
  const hex = createHash("sha256").update(JSON.stringify(["advisor-v1",userId,id.toLowerCase()])).digest("hex");
  return [hex.slice(0,8),hex.slice(8,12),"5"+hex.slice(13,16),"a"+hex.slice(17,20),hex.slice(20,32)].join("-");
}
