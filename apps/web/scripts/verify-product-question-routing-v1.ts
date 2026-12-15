/** Offline regression: actual Single Brain parsing/scheduling, mocked model I/O. */
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { REQUEST_CATEGORIES } from "../src/lib/request-category-engine";
import { catalogQuestionsManagedByApp } from "../src/lib/request-composer/product-question-routing";
import { syncFromText } from "../src/lib/request-composer/sync";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { trustedQuestionContext } from "../src/server/request-understanding/engine/question-context";
import { createConversationService, type Conversation, type AssistantDependencies } from "../src/server/request-understanding/engine/conversation";
import { ConversationStore } from "../src/server/request-understanding/engine/conversation-store";

async function main() {
  const root = await mkdtemp(path.join(tmpdir(), "talepo-question-routing-"));
  let assertions = 0;
  const check = (condition: unknown, message: string) => { assert.ok(condition, message); assertions++; };
  const examples: Record<string, string> = {
    automotive: "bmw 3.20d arıyorum", appliances: "buzdolabı arıyorum",
    technology: "dizüstü bilgisayar arıyorum", health: "tekerlekli sandalye arıyorum",
    furniture: "yemek masası arıyorum", machinery: "CNC torna makinesi arıyorum",
    "home-kitchen": "tencere arıyorum", printing: "kartvizit bastırmak istiyorum",
    baby: "bebek bezi arıyorum", "real-estate": "Ankara Çankaya satılık daire arıyorum",
    services: "ev temizliği hizmeti arıyorum",
  };
  const calls = { extract: 0, analyze: 0, question: 0, interpret: 0 };
  const total = () => Object.values(calls).reduce((sum, n) => sum + n, 0);
  const deps: AssistantDependencies = {
    trustedContext: trustedQuestionContext,
    extract: async () => { calls.extract++; return { output: { product: "Test ürünü", attributes: {} }, usage: {} }; },
    analyze: async () => { calls.analyze++; return { output: { topics: [] }, usage: {} }; },
    question: async () => { calls.question++; return { output: { question: { key: `topic${calls.question}`, text: calls.question % 2 ? "Hangi gitar türünü arıyorsun?" : "Hangi gövde ölçüsü sana uygun?", reason: "Uygun teklif için.", example: "Örnek" }, reason: "Uygun teklif için." }, usage: {} }; },
    interpret: async () => { calls.interpret++; return { output: { closed: true, extra_topics: [] }, usage: {} }; },
  };
  try {
    const store = new ConversationStore<Conversation>(root);
    const service = createConversationService(store, deps);
    const owner = "routing-test";
    for (const category of REQUEST_CATEGORIES) {
      const text = examples[category.id];
      check(!!text, `Coverage for ${category.id}`);
      const { state } = syncFromText(null, text);
      check(state.understanding.category.value === category.id, `${category.id}: actual parser`);
      check(catalogQuestionsManagedByApp(state.understanding), `${category.id}: UI route`);
      const result = await service.start(owner, randomUUID(), text);
      check(result.questionsManagedByApp && result.status === "done" && !result.question, `${category.id}: backend route`);
    }
    check(calls.extract === 11 && calls.analyze === 0 && calls.question === 0, "Catalog keeps extraction; no generated-question or topic-analysis calls");
    check(trustedQuestionContext("koltuk arıyorum").context.catalog_questions_managed_by_app === true, "Ambiguous built-in roots keep category clarification");
    check(trustedQuestionContext("gitar arıyorum").context.catalog_questions_managed_by_app === false, "Unmatched product uses generated questions");
    check(trustedQuestionContext("gitar arıyorum", "technology").context.catalog_questions_managed_by_app === true, "Explicit root selection");
    check(trustedQuestionContext("gitar arıyorum", "invented-root").context.catalog_questions_managed_by_app === false, "Invalid root is not catalog evidence");
    const blockedBefore = total();
    const blocked = await service.start(owner, randomUUID(), "Aracımı satmak istiyorum", "automotive");
    check(!blocked.question && blocked.status === "done" && total() === blockedBefore, "Root selection cannot bypass scope gate");

    // A real prepared BMW question must survive enabling the external provider.
    const { state } = syncFromText(null, examples.automotive);
    const fieldStates = Object.fromEntries(Object.entries(state.fields).map(([key, f]) => [key, { kind: f?.kind, value: f?.kind === "VALUE" ? String(f.value ?? "") : null, provenance: f?.provenance }]));
    const bmwInput = { categoryId: "automotive", needType: "vehicle",
      candidates: resolveHybridQuestions(state).candidates, fieldStates,
      values: { title: "BMW 3.20d", city: "Ankara", budget: "1500000 TL" },
      optionalProductQuestionsManagedExternally: !catalogQuestionsManagedByApp(state.understanding) };
    const scheduled = scheduleComposerQuestions(bmwInput);
    check(scheduled.visible.some((q) => q.consumesProductTopic), "BMW prepared product question stays visible");
    check(scheduled.visible.every((q) => !q.fieldKey.startsWith("assistant:")), "BMW questions use prepared field contracts");
    const firstKey = scheduled.visible[0].fieldKey;
    // Kurucu (2026-11-30): iki ürün konusu bütçesi kalktı; atlanan konu geri
    // gelmez, sıradaki hazır konu sorulur, cevaplanan konu tekrar sorulmaz.
    const second = scheduleComposerQuestions({ ...bmwInput, shownTopicKeys: [firstKey], optionalSkippedKeys: [firstKey] });
    check(second.visible.length > 0 && second.visible[0].consumesProductTopic && second.visible.every((q) => q.fieldKey !== firstKey), "Prepared next question after skip");
    const twoKeys = [firstKey, second.visible[0].fieldKey];
    const third = scheduleComposerQuestions({ ...bmwInput, shownTopicKeys: twoKeys, optionalSkippedKeys: twoKeys }).visible;
    check(third.length > 0 && third.every((q) => q.consumesProductTopic && !twoKeys.includes(q.fieldKey)), "Prepared path continues after two skipped topics");
    check(scheduleComposerQuestions({ ...bmwInput, answeredKeys: ["brand", "model"] }).visible.every((q) => q.fieldKey !== "brand" && q.fieldKey !== "model"), "Answered brand/model are not asked again");
    const yearMileage = scheduleComposerQuestions({ ...bmwInput, fieldStates: { ...fieldStates,
      modelYear: { kind: "VALUE", value: "2020", provenance: "EXPLICIT_TEXT" },
      mileage: { kind: "VALUE", value: "100000", provenance: "EXPLICIT_TEXT" },
    }, answeredKeys: ["modelYear", "mileage"] }).visible;
    check(yearMileage.length > 0 && yearMileage.every((q) => q.fieldKey !== "modelYear" && q.fieldKey !== "mileage"), "Year and mileage answered, remaining vehicle topics continue");

    // Re-open a draft created before the routing fix, without deleting its audit.
    const legacyService = createConversationService(store, { ...deps, trustedContext: () => ({ context: {}, blocked: false }) });
    const legacy = await legacyService.start(owner, randomUUID(), examples.automotive);
    const saved = (await store.read(legacy.id, owner))!;
    const snapshot = JSON.stringify(saved);
    const before = total();
    const restored = service.view(saved);
    check(restored.questionsManagedByApp && !restored.question && restored.status === "done", "Old pending generated question is hidden");
    check(!(await service.start(owner, legacy.id, examples.automotive)).question, "Duplicate start cannot restore old question");
    check(!(await service.answer(owner, legacy.id, legacy.revision, legacy.question!.id, randomUUID(), "2020", false)).question, "Stale reply cannot invoke the old provider path");
    saved.status = "error";
    await store.save(saved);
    check(!(await service.retry(owner, legacy.id, saved.revision)).question, "Retry cannot generate a catalog question");
    saved.status = "ready";
    check(JSON.stringify(saved) === snapshot && total() === before, "Historical output preserved, zero additional calls");

    const beforeGenerated = calls.question;
    let outside = await service.start(owner, randomUUID(), "gitar arıyorum");
    check(!outside.questionsManagedByApp && !!outside.question, "Out-of-catalog first generated question");
    outside = await service.answer(owner, outside.id, outside.revision, outside.question!.id, randomUUID(), "Geçiyorum", true);
    check(outside.remaining === 1 && !!outside.question, "Out-of-catalog second question");
    outside = await service.answer(owner, outside.id, outside.revision, outside.question!.id, randomUUID(), "Geçiyorum", true);
    check(outside.remaining === 0 && !outside.question && calls.question === beforeGenerated + 2, "No third question call");
    console.log(JSON.stringify({ ok: true, assertions, roots: REQUEST_CATEGORIES.length, inferenceCalls: 0, bmwPreparedFields: scheduled.visible.map((q) => q.fieldKey) }));
  } finally {
    const resolved = path.resolve(root);
    assert.ok(path.dirname(resolved) === path.resolve(tmpdir()) && path.basename(resolved).startsWith("talepo-question-routing-"));
    await rm(resolved, { recursive: true, force: true });
  }
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
