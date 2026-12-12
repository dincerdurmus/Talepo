/**
 * HİZMETLERDE SORUYU KİM SORAR — DOĞRULAYICI (kurucu, 2026-12-13).
 *
 * Kurucu: "Bunları yapay zekâ karar vermeyecek mi, daraltmaya gerek var mı?"
 * Karar: hazır soru kümesi olan hizmette soruları uygulama sorar; kümesi
 * olmayan hizmette ürün sorusunu asistan seçer. Böylece web sitesi, fotoğrafçı
 * ya da muhasebeci talebinde "Kaç oda, kaç metrekare ya da kaç parça?" sorusu
 * ekrana çıkmaz (canlıda 2026-12-13'te çıktığı ölçüldü).
 *
 * NEYİ ÖLÇER:
 *  S1 kümesi olmayan hizmette sunucu soruyu asistana bırakır.
 *  S2 kümesi olan hizmette sorular uygulamada kalır.
 *  S3 sayfa ile sunucu her cümlede aynı kararı verir.
 *  S4 öteki on kökte hiçbir şey değişmez: sorular uygulamadadır.
 *  S5 kategorisi olmayan talep eskisi gibi asistandadır.
 *  S6 kümesi olan hizmette sabit liste genel iş büyüklüğü ve adet sormaz.
 *  S7 konuşma servisi: kümesi olmayan hizmette model çağrılır ve soru gelir;
 *     kümesi olan hizmette tek model çağrısı yapılmaz.
 *
 * Model çağrısı yoktur. Asistanın hizmet talebinde NE sorduğunu ölçmez; o
 * ölçüm canlı modelle ayrıca yapılır.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { catalogQuestionsManagedByApp, serviceHasPreparedQuestions } from "../src/lib/request-composer/product-question-routing";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { syncFromText } from "../src/lib/request-composer/sync";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import {
  createConversationService,
  type AssistantDependencies,
  type Conversation,
} from "../src/server/request-understanding/engine/conversation";
import { ConversationStore } from "../src/server/request-understanding/engine/conversation-store";
import { trustedQuestionContext } from "../src/server/request-understanding/engine/question-context";

/** Hazır kümesi OLMAYAN hizmetler: soru asistanındır. İlk üçü canlıda ölçülen cümlelerdir. */
const AI_SERVICES = [
  "web sitesi yaptırmak istiyorum",
  "düğün için fotoğrafçı arıyorum",
  "çamaşır makinesi tamiri",
  "muhasebeci arıyorum",
  "çeviri hizmeti arıyorum",
  "özel matematik dersi",
  "kombi bakımı",
  "klima montajı yaptırmak istiyorum",
  "logo tasarımı yaptırmak istiyorum",
];

/** Hazır kümesi OLAN hizmetler: sorular uygulamada kalır. */
const APP_SERVICES = [
  "ev temizliği hizmeti arıyorum",
  "evden eve nakliyat arıyorum",
  "elektrikçi arıyorum",
  "boya badana yaptırmak istiyorum",
  "halı yıkama",
  "direksiyon dersi almak istiyorum",
  "parça eşya taşıma",
];

/** Öteki on kök: bu karar onlara dokunmaz. */
const OTHER_ROOTS: Record<string, string> = {
  automotive: "bmw 3.20d arıyorum",
  appliances: "buzdolabı arıyorum",
  technology: "dizüstü bilgisayar arıyorum",
  health: "tekerlekli sandalye arıyorum",
  furniture: "yemek masası arıyorum",
  machinery: "CNC torna makinesi arıyorum",
  "home-kitchen": "tencere arıyorum",
  printing: "kartvizit bastırmak istiyorum",
  baby: "bebek bezi arıyorum",
  "real-estate": "Ankara Çankaya satılık daire arıyorum",
};

const OUTSIDE = ["nikah şekeri arıyorum", "akvaryum arıyorum", "olta yemi arıyorum"];

let total = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  total += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "ok  " : "FAIL"} — ${name}${!ok && detail ? `: ${detail}` : ""}`);
}

const serverManaged = (text: string) => trustedQuestionContext(text).context.catalog_questions_managed_by_app === true;
const pageManaged = (text: string) => catalogQuestionsManagedByApp(syncFromText(null, text).state.understanding);
const categoryOf = (text: string) => syncFromText(null, text).state.categoryId ?? null;

/** Sabit listenin sırayla soracağı alanlar (sayfanın kullandığı zamanlayıcıyla). */
function fixedQuestionKeys(text: string): string[] {
  const { state } = syncFromText(null, text);
  const hybrid = resolveHybridQuestions(state);
  const values: Record<string, string> = { ...toResolverFieldBag(state) };
  const fieldStates: Record<string, { kind: string; value: string | null; provenance: string | null }> = Object.fromEntries(
    Object.entries(state.fields).map(([key, field]) => [
      key,
      { kind: field.kind, value: field.kind === "VALUE" ? String(field.value ?? "") : null, provenance: field.provenance ?? null },
    ]),
  );
  const answered: string[] = [];
  const keys: string[] = [];
  for (let i = 0; i < 40; i++) {
    const schedule = scheduleComposerQuestions({
      categoryId: state.categoryId ?? "services",
      needType: state.fields.needType?.kind === "VALUE" ? String(state.fields.needType.value ?? "") : null,
      candidates: hybrid.candidates,
      values,
      fieldStates,
      answeredKeys: answered,
    });
    const next = schedule.visible[0];
    if (!next) break;
    keys.push(next.fieldKey);
    const answer = next.fieldKey === "quantity" ? "1 adet" : next.fieldKey === "budget" ? "25000" : next.fieldKey === "city" ? "İstanbul / Kadıköy" : "x";
    values[next.fieldKey] = answer;
    fieldStates[next.fieldKey] = { kind: "VALUE", value: answer, provenance: "EXPLICIT_BROWSE" };
    answered.push(next.fieldKey);
  }
  return keys;
}

async function main(): Promise<void> {
  const notService = [...AI_SERVICES, ...APP_SERVICES].filter((text) => categoryOf(text) !== "services");
  check("S0 sınav cümlelerinin hepsi Hizmetler kökünde okunur", notService.length === 0, notService.join(" | "));

  const s1 = AI_SERVICES.filter((text) => serverManaged(text) || serviceHasPreparedQuestions(text));
  check(`S1 kümesi olmayan hizmette soru asistana bırakılır (${AI_SERVICES.length} cümle)`, s1.length === 0, s1.join(" | "));

  const s2 = APP_SERVICES.filter((text) => !serverManaged(text) || !serviceHasPreparedQuestions(text));
  check(`S2 kümesi olan hizmette sorular uygulamada kalır (${APP_SERVICES.length} cümle)`, s2.length === 0, s2.join(" | "));

  const everything = [...AI_SERVICES, ...APP_SERVICES, ...Object.values(OTHER_ROOTS), ...OUTSIDE];
  const s3 = everything.filter((text) => serverManaged(text) !== pageManaged(text));
  check(`S3 sayfa ile sunucu aynı kararı verir (${everything.length} cümle)`, s3.length === 0, s3.join(" | "));

  const s4 = Object.entries(OTHER_ROOTS).filter(([root, text]) => categoryOf(text) !== root || !serverManaged(text)).map(([root, text]) => `${root}: ${text}`);
  check("S4 öteki on kökte sorular uygulamadadır", Object.keys(OTHER_ROOTS).length === 10 && s4.length === 0, s4.join(" | "));

  const s5 = OUTSIDE.filter((text) => serverManaged(text));
  check("S5 kategorisi olmayan talep asistandadır", s5.length === 0, s5.join(" | "));

  const s6 = APP_SERVICES.map((text) => ({ text, keys: fixedQuestionKeys(text) }))
    .filter((row) => row.keys.includes("jobSize") || row.keys.includes("quantity") || row.keys.length < 3)
    .map((row) => `${row.text}: ${row.keys.join(",")}`);
  check("S6 kümesi olan hizmette sabit liste iş büyüklüğü ve adet sormaz, kendi sorularını sorar", s6.length === 0, s6.join(" | "));

  check("S6b metin yoksa eski davranış korunur", serviceHasPreparedQuestions("") && serviceHasPreparedQuestions(null)
    && catalogQuestionsManagedByApp({ category: syncFromText(null, AI_SERVICES[0]!).state.understanding.category }));

  const root = await mkdtemp(path.join(tmpdir(), "service-question-owner-"));
  try {
    const calls = { extract: 0, analyze: 0, question: 0 };
    const deps: AssistantDependencies = {
      trustedContext: trustedQuestionContext,
      extract: async () => { calls.extract += 1; return { output: { product: "Web sitesi", request_kind: "service", attributes: {} }, usage: {} }; },
      analyze: async () => { calls.analyze += 1; return { output: { product: "Web sitesi", product_understood: true, topics: [] }, usage: {} }; },
      question: async () => {
        calls.question += 1;
        return { output: { question: { key: "site_turu", text: "Nasıl bir web sitesi istiyorsunuz?", reason: "Doğru teklif için.", example: "Kurumsal", options: ["Kurumsal", "E-ticaret", "Blog"] }, reason: "Doğru teklif için." }, usage: {} };
      },
      interpret: async () => ({ output: { closed: true, reason: "test", extra_topics: [] }, usage: {} }),
    };
    const service = createConversationService(new ConversationStore<Conversation>(root), deps);

    const asked = await service.start("owner", randomUUID(), AI_SERVICES[0]!);
    check("S7 kümesi olmayan hizmette model çağrılır ve soru gösterilir",
      asked.questionsManagedByApp === false && asked.status === "ready" && asked.question?.text === "Nasıl bir web sitesi istiyorsunuz?" && calls.question === 1,
      JSON.stringify({ managed: asked.questionsManagedByApp, status: asked.status, question: asked.question?.text ?? null, calls }));

    const before = calls.extract + calls.analyze + calls.question;
    const quiet = await service.start("owner", randomUUID(), APP_SERVICES[0]!);
    const spent = calls.extract + calls.analyze + calls.question - before;
    check("S7b kümesi olan hizmette asistan soru sormaz, soru ve analiz çağrısı yapılmaz",
      quiet.questionsManagedByApp === true && quiet.question === null && calls.question === 1 && spent <= 1,
      JSON.stringify({ managed: quiet.questionsManagedByApp, question: quiet.question?.text ?? null, spent }));
  } finally {
    await rm(root, { recursive: true, force: true });
  }

  console.log(failures.length ? `FAILED ${failures.length} / ${total}` : `PASSED ${total} / ${total}`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
