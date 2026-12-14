import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createConversationService, assistantView, type Conversation, type AssistantDependencies } from "../src/server/request-understanding/engine/conversation";
import { ConversationStore, ConversationError } from "../src/server/request-understanding/engine/conversation-store";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import type { Json } from "../src/server/request-understanding/engine/contracts";

async function main() {
  const root = await mkdtemp(path.join(tmpdir(), "request-assistant-"));
  let assertions = 0;
  const check = (condition: unknown) => { assert.ok(condition); assertions++; };
  try {
    const calls = { extract: 0, analyze: 0, question: 0, reply: 0 };
    let failQuestion = false;
    const deps: AssistantDependencies = {
      trustedContext: () => ({ context: {}, blocked: false }),
      extract: async () => { calls.extract++; return { output: { product: "Bardak", attributes: {} }, usage: {} }; },
      analyze: async ({ buyer_text }) => { calls.analyze++; return { output: { product: "Bardak", product_understood: true, topics: buyer_text.includes("iki tercih") ? ["iki", "tercih"].map((t) => ({ id: t, topic: t, source_text: t, classification: "counted", reason: "test" })) : [] }, usage: {} }; },
      question: async () => { calls.question++; if (failQuestion) throw new Error("private upstream error"); return { output: { question: { key: `topic${calls.question}`, text: calls.question === 2 ? "Hangi malzemeden olsun?" : "Hangi renk olsun?", example: "Örnek", reason: "Uygun teklif için." }, reason: "Uygun teklif için." }, usage: {} }; },
      interpret: async (input) => { calls.reply++; const reply = (input as Record<string, Json>).reply; return { output: { closed: reply !== "Başka soru istemiyorum", reason: "test", extra_topics: reply === "Kırmızı, ısıya dayanıklı" ? [{ topic: "dayanıklılık", source_text: "ısıya dayanıklı" }] : [] }, usage: {} }; },
    };
    const store = new ConversationStore<Conversation>(root);
    const service = createConversationService(store, deps);
    const owner = "owner1";
    const id = randomUUID();
    let view = await service.start(owner, id, "Bardak arıyorum");
    check(view.question && view.remaining === 2);
    check(calls.question === 1);
    check((await service.start(owner, id, "Bardak arıyorum")).question?.id === view.question?.id);
    check(calls.question === 1);
    const pendingId = view.question!.id; const action = randomUUID();
    view = await service.answer(owner, id, view.revision, pendingId, action, "Bu konuyu geçiyorum.", true);
    check(view.remaining === 1 && view.turns.length === 1 && !!view.question);
    check(calls.question === 2 && calls.reply === 0);
    check((await service.answer(owner, id, 1, pendingId, action, "Bu konuyu geçiyorum.", true)).revision === view.revision);
    check(calls.question === 2);
    await assert.rejects(service.answer(owner, id, 0, pendingId, randomUUID(), "eski", false), ConversationError); assertions++;
    view = await service.answer(owner, id, view.revision, view.question!.id, randomUUID(), "Bu konuyu geçiyorum.", true);
    check(view.remaining === 0 && view.status === "done" && !view.question);
    check(calls.question === 2); // a third paid question call is never made
    const restored = await new ConversationStore<Conversation>(root).read(id, owner);
    check(restored && assistantView(restored).turns.length === 2);
    check((await store.latest(owner))?.id === id);
    await assert.rejects(store.read(id, "another-owner"), ConversationError); assertions++;
    await assert.rejects(store.read("../../escape", owner), ConversationError); assertions++;
    let release!: () => void;
    const held = store.exclusive(owner, () => new Promise<void>((r) => { release = r; }));
    while (!release) await new Promise((r) => setTimeout(r, 1));
    await assert.rejects(store.exclusive(owner, async () => {}), ConversationError); assertions++;
    release(); await held;
    const before = calls.question;
    const two = await service.start(owner, randomUUID(), "iki tercih bardak arıyorum");
    check(two.remaining === 0 && !two.question && calls.question === before);
    let refusal = await service.start(owner, randomUUID(), "Fincan arıyorum");
    const originalQ = refusal.question!.id;
    refusal = await service.answer(owner, refusal.id, refusal.revision, originalQ, randomUUID(), "Başka soru istemiyorum", false);
    check(refusal.remaining === 2 && refusal.question?.id === originalQ);
    check(refusal.replies.some((r) => r.answer === "Başka soru istemiyorum"));
    check(calls.question === before + 1);
    refusal = await service.answer(owner, refusal.id, refusal.revision, originalQ, randomUUID(), "Kırmızı, ısıya dayanıklı", false);
    check(refusal.remaining === 0 && !refusal.question);
    failQuestion = true;
    const failed = await service.start(owner, randomUUID(), "Tabak arıyorum");
    check(failed.status === "error" && !failed.question && !JSON.stringify(failed).includes("upstream"));
    const oldExtract = calls.extract;
    failQuestion = false;
    const retried = await service.retry(owner, failed.id, failed.revision);
    check(retried.status === "ready" && calls.extract === oldExtract);
    const publicText = JSON.stringify(retried);
    check(!/owner1|remaining_question_budget|calls|usage|initial_topic_analysis/.test(publicText));
    const original = scheduleComposerQuestions({ categoryId: "furniture", candidates: [], values: {} });
    const external = scheduleComposerQuestions({ categoryId: "furniture", candidates: [], values: {}, optionalProductQuestionsManagedExternally: true });
    check(external.visible.every((q) => !q.consumesProductTopic));
    // 2 Aralık kararı: adet bu akışta yayın kilidi değil. Form bütçe ve konumu yönetir.
    check(!external.blockingFieldKeys.includes("quantity"));
    for (const field of ["budget", "city"]) {
      check(external.blockingFieldKeys.includes(field));
      check(external.visible.some(question => question.fieldKey === field));
    }
    check(original.remainingCriticalCount >= external.remainingCriticalCount);
    const blocked = createConversationService(store, { ...deps, trustedContext: () => ({ context: {}, blocked: true }) });
    const beforeBlocked = calls.extract + calls.analyze + calls.question;
    check((await blocked.start(owner, randomUUID(), "Kapsam dışı örnek")).status === "done");
    check(beforeBlocked === calls.extract + calls.analyze + calls.question);
    console.log(JSON.stringify({ ok: true, assertions, inferenceCalls: 0 }));
  } finally { await rm(root, { recursive: true, force: true }); }
}
void main().catch(() => { console.error("Request assistant verification failed"); process.exitCode = 1; });
