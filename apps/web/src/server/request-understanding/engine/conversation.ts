import { randomUUID } from "node:crypto";
import type { AssistantView } from "@/lib/request-assistant-contract";
import { QUESTION_GUARD_MESSAGE, reviewAssistantQuestion } from "@/lib/request-assistant-question-guard";
import type { Json } from "./contracts";
import { ConversationError, type ConversationRepository } from "./conversation-store";

type Result = { output: Json; usage: unknown };
type Question = { key: string; text: string; reason: string; example: string; options?: string[] };
type Topic = { id: string; topic: string; source_text: string; outcome: "initial_closed" | "answered" | "skipped" };
type History = { role: "user" | "assistant"; content: string };
export type Conversation = {
  id: string; owner: string; buyerText: string; revision: number; createdAt: string; updatedAt: string;
  context: Record<string, Json>; history: History[]; topics: Topic[];
  analysis: Json | null; extraction: Json | null; extractedAt: number;
  pending: { id: string; question: Question } | null;
  turns: AssistantView["turns"]; replies?: AssistantView["turns"]; status: AssistantView["status"]; message: string;
  receipts: string[]; calls: { stage: string; usage: unknown }[];
};
type Buyer = { buyer_text: string; history: Json[]; application_context: Record<string, Json> };
export type AssistantDependencies = {
  meterStart?: (work: () => Promise<AssistantView>) => Promise<AssistantView>;
  extract: (b: Buyer) => Promise<Result>;
  analyze: (b: Buyer) => Promise<Result>;
  question: (b: Buyer, control: Json) => Promise<Result>;
  interpret: (context: Json) => Promise<Result>;
  trustedContext: (text: string, selectedRootCategoryId?: string) => { context: Record<string, Json>; blocked: boolean };
};
const object = (v: Json | null): Record<string, Json> => v && !Array.isArray(v) && typeof v === "object" ? v : {};
export const remaining = (c: Conversation) => Math.max(0, 2 - c.topics.length);
export function assistantView(c: Conversation): AssistantView {
  const e = object(c.extraction);
  const managed = c.context.catalog_questions_managed_by_app === true;
  const appHandoff = managed && c.status !== "working" && c.extraction !== null && c.extractedAt === c.history.filter((m) => m.role === "user").length;
  return { id: c.id, revision: c.revision, buyerText: c.buyerText, questionsManagedByApp: managed,
    status: appHandoff ? "done" : c.status,
    message: appHandoff ? "Ürün sorularını uygulama yönetiyor." : c.message,
    question: !managed && c.pending && c.status !== "working" ? {
      id: c.pending.id,
      text: c.pending.question.text,
      reason: c.pending.question.reason,
      example: c.pending.question.example,
      options: Array.isArray(c.pending.question.options)
        ? [...new Set(c.pending.question.options.map((o) => String(o).trim()).filter(Boolean))].slice(0, 5)
        : undefined,
    } : null,
    turns: c.turns, replies: c.replies ?? c.turns, remaining: remaining(c), closedCount: c.topics.length,
    product: typeof e.product === "string" ? e.product : null, attributes: object(e.attributes), extraction: c.extraction as AssistantView["extraction"] };
}
export function createConversationService(store: ConversationRepository<Conversation>, deps: AssistantDependencies) {
  function trusted(c: Conversation) {
    return deps.trustedContext(c.buyerText, typeof c.context.selected_root_category === "string" ? c.context.selected_root_category : undefined);
  }
  function view(c: Conversation) {
    // Re-evaluate old drafts too. Preserve their raw history and model output
    // for audit, but never present or accept a superseded generated question.
    const policy = trusted(c);
    const context = { ...c.context, ...policy.context, catalog_questions_managed_by_app: policy.context.catalog_questions_managed_by_app === true };
    const result = assistantView({ ...c, context });
    return policy.blocked
      ? { ...result, question: null, status: "done" as const, message: "Bu talep için ürün sorusu açılamıyor. Talebin kapsamını kontrol et." }
      : result;
  }
  async function save(c: Conversation) { c.updatedAt = new Date().toISOString(); await store.save(c); }
  async function run(c: Conversation) {
    const policy = trusted(c);
    c.context = { ...c.context, ...policy.context, catalog_questions_managed_by_app: policy.context.catalog_questions_managed_by_app === true };
    if (policy.blocked) return view(c);
    if (c.status === "error") c.message = "";
    c.status = "working"; await save(c);
    const buyer: Buyer = { buyer_text: c.buyerText, history: c.history as Json[], application_context: c.context };
    try {
      const userReplyCount = c.history.filter((m) => m.role === "user").length;
      if (c.extractedAt !== userReplyCount) {
        const result = await deps.extract(buyer);
        c.extraction = result.output; c.extractedAt = userReplyCount; c.calls.push({ stage: "extraction", usage: result.usage }); await save(c);
      }
      if (!c.analysis && c.context.catalog_questions_managed_by_app !== true) {
        const result = await deps.analyze({ ...buyer, history: [] });
        const topics = object(result.output).topics;
        if (!Array.isArray(topics)) throw new Error("analysis_invalid");
        const seen = new Set<string>();
        const closed: Topic[] = [];
        for (const raw of topics) {
          const topic = object(raw);
          if (typeof topic.id !== "string" || !topic.id.trim() || seen.has(topic.id) || typeof topic.source_text !== "string" || !topic.source_text.trim() || !c.buyerText.includes(topic.source_text)) throw new Error("analysis_ungrounded");
          seen.add(topic.id);
          if (topic.classification === "counted") closed.push({ id: `initial:${topic.id}`, topic: String(topic.topic), source_text: topic.source_text, outcome: "initial_closed" });
        }
        c.analysis = result.output; c.topics = closed; c.calls.push({ stage: "analysis", usage: result.usage }); await save(c);
      }
      if (!remaining(c) || c.context.catalog_questions_managed_by_app === true) {
        c.pending = null;
        c.status = "done"; c.message = !remaining(c) ? "İki ürün konusu sınırına ulaşıldı. Gerekli form bilgileriyle devam edebilirsin." : "Ürün sorularını uygulama yönetiyor.";
      } else if (c.pending) { c.status = "ready"; }
      else {
        const result = await deps.question(buyer, {
          remaining_question_budget: remaining(c), closed_topics: c.topics as unknown as Json,
          initial_topic_analysis: c.analysis, pending_question: null,
        });
        const output = object(result.output);
        c.calls.push({ stage: "question", usage: result.usage });
        if (output.question === null) { c.status = "done"; c.message = String(output.reason); }
        else {
          const q = output.question as unknown as Question;
          if (!q || typeof q.key !== "string" || c.turns.length >= 2) throw new Error("invalid_question");
          // SORU BEKÇİSİ (kurucu, 2026-12-13). Model istemdeki soru kurallarını
          // çiğnediyse soru gösterilmez ve geçmişe yazılmaz; asistan bu adımda
          // soru sormamış sayılır. Hangi kuralın tuttuğu denetim için saklanır.
          const verdict = reviewAssistantQuestion({ question: q, buyerText: c.buyerText,
            closedKeys: c.topics.map(t => t.topic),
            previousQuestions: c.turns.map(t => t.question),
          });
          if (!verdict.ok) {
            c.calls.push({ stage: `question_rejected:${verdict.rule}`, usage: null });
            c.pending = null; c.status = "done";
            c.message = verdict.rule === "repeated_question" ? "Talebini kontrol edip devam edebilirsin." : QUESTION_GUARD_MESSAGE;
          } else {
            c.pending = { id: randomUUID(), question: { ...q, options: verdict.options } };
            c.history.push({ role: "assistant", content: JSON.stringify(result.output) });
            c.status = "ready"; c.message = "";
          }
        }
      }
    } catch {
      c.status = "error"; c.message = "Değerlendirme tamamlanamadı. Kaydın korundu; tekrar deneyebilirsin.";
    }
    c.revision += 1; await save(c); return view(c);
  }
  return {
    store,
    view,
    async start(owner: string, id: string, text: string, selectedRootCategoryId?: string) {
      if (text.trim().length < 5 || text.length > 20_000) throw new ConversationError("invalid");
      return store.exclusive(owner, async () => {
        const existing = await store.read(id, owner);
        if (existing) { if (existing.buyerText !== text) throw new ConversationError("conflict"); return view(existing); }
        const trusted = deps.trustedContext(text, selectedRootCategoryId);
        const c: Conversation = { id, owner, buyerText: text, revision: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), context: trusted.context, history: [], topics: [], analysis: null, extraction: null, extractedAt: -1, pending: null, turns: [], replies: [], receipts: [], calls: [], status: "working", message: "" };
        if (trusted.blocked) { c.status = "done"; c.message = "Bu talep için ürün sorusu açılamıyor. Talebin kapsamını kontrol et."; await save(c); return view(c); }
        return deps.meterStart ? deps.meterStart(() => run(c)) : run(c);
      });
    },
    async answer(owner: string, id: string, revision: number, pendingId: string, actionId: string, text: string, skipped: boolean) {
      if (!actionId || actionId.length > 80 || !text.trim() || text.length > 4_000) throw new ConversationError("invalid");
      return store.exclusive(owner, async () => {
        const c = await store.read(id, owner);
        if (!c) throw new ConversationError("not_found");
        if (c.receipts.includes(actionId)) return view(c);
        const policy = trusted(c);
        if (policy.blocked || policy.context.catalog_questions_managed_by_app === true) return view(c);
        if (c.revision !== revision || c.pending?.id !== pendingId || c.status !== "ready") throw new ConversationError("conflict");
        if ((c.replies ?? c.turns).length >= 5 && !skipped) throw new ConversationError("invalid");
        let closed = skipped; let extras: Json[] = [];
        if (!skipped) {
          // Do not consume the pending topic on a general refusal or unrelated reply.
          // Persist a working marker before paid work: losing a DB session lock
          // must not let another worker start a duplicate reply interpretation.
          c.status = "working"; await save(c);
          try {
            const interpreted = await deps.interpret({ buyer_text: c.buyerText, history: c.history as Json[], pending_question: c.pending.question, closed_topics: c.topics as unknown as Json, reply: text } as unknown as Json);
            const value = object(interpreted.output); closed = value.closed === true;
            extras = Array.isArray(value.extra_topics) ? value.extra_topics : [];
            c.calls.push({ stage: "reply", usage: interpreted.usage });
            if (extras.some((raw) => { const t = object(raw); return typeof t.source_text !== "string" || !t.source_text.trim() || !text.includes(t.source_text); })) throw new ConversationError("invalid");
          } catch (error) {
            c.status = "ready"; c.message = "Cevap işlenemedi. Kaydedilmiş konular korunuyor; cevabı tekrar gönderebilirsin.";
            await save(c); throw error;
          }
        }
        c.replies ??= [...c.turns];
        c.replies.push({ question: c.pending.question.text, answer: text, skipped });
        c.history.push({ role: "user", content: text }); c.receipts.push(actionId);
        for (const raw of extras) {
          const t = object(raw);
          if (!c.topics.some((prior) => prior.topic.toLocaleLowerCase("tr-TR") === String(t.topic).toLocaleLowerCase("tr-TR"))) c.topics.push({ id: randomUUID(), topic: String(t.topic), source_text: String(t.source_text), outcome: "answered" });
        }
        if (!closed) {
          c.message = "Bu cevap gösterilen konuyu kapatmadı. Soruyu cevaplayabilir veya Bu konuyu geç düğmesini kullanabilirsin.";
          await save(c); return run(c);
        }
        c.topics.push({ id: c.pending.id, topic: c.pending.question.key, source_text: text, outcome: skipped ? "skipped" : "answered" });
        c.turns.push({ question: c.pending.question.text, answer: text, skipped }); c.pending = null;
        await save(c); return run(c);
      });
    },
    async retry(owner: string, id: string, revision: number) {
      return store.exclusive(owner, async () => {
        const c = await store.read(id, owner);
        if (!c) throw new ConversationError("not_found");
        const policy = trusted(c);
        if (policy.blocked || (policy.context.catalog_questions_managed_by_app === true && view(c).status === "done")) return view(c);
        if (c.status !== "error" || revision !== c.revision) throw new ConversationError("conflict");
        return deps.meterStart && !c.replies?.length && !c.turns.length ? deps.meterStart(() => run(c)) : run(c);
      });
    },
  };
}
