/**
 * YAPAY ZEKÂ SORU EDİTÖRÜ (kurucu, 2026-12-06).
 *
 * Kurucu: "2027 Honda arıyorum yazınca satın alma yazıyorsun, sıfır ikinci
 * el ve yenilenmiş çıkıyor; yenilenmişin orada olmaması lazım. Bunun gibi
 * kayan sorular var." Seçilen yol: yapay zekâ soruları sıfırdan YAZMAZ, kural
 * motorunun planını (`buildRuleQuestionPlan`) DÜZENLER:
 *   - bu talep için anlamsız soruyu çıkarır (skip),
 *   - bir sorunun bu ürün için anlamsız seçeneklerini atar (drop),
 *   - cümlenin zaten cevapladığı seçmeli soruyu doldurur (prefill),
 *   - kalanları önemine göre sıralar (order),
 *   - teklif için gerçekten önemli, listede olmayan en çok iki soru ekler (add).
 * Cevaplar yine bizim alanlarımıza düşer; tedarikçi filtreleri ve eşleşme
 * bozulmaz. Yapay zekânın her düzenlemesi kayda değerdir: aynı düzeltme
 * tekrar ettikçe kurucu onayıyla kural motoruna öğretilir.
 *
 * GÜVEN SINIRI BURADADIR. Modelin cevabı olduğu gibi kullanılmaz:
 *   - yalnız plandaki anahtarlar ve o sorunun kendi seçenekleri geçerlidir,
 *   - yayını tutan soru (bütçe, konum, adet…) atlanamaz ve doldurulamaz,
 *   - bir sorunun bütün seçenekleri atılamaz,
 *   - eklenen soru en çok iki tanedir ve boyu sınırlıdır.
 * Geçersiz her parça sessizce düşer; editör çökerse ya da kapalıysa kural
 * planı olduğu gibi kalır.
 */

import type { RuleQuestionPlan } from "@/lib/request-composer/v2/question-plan";

import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

export type QuestionEdit = {
  /** Sorulacak anahtarlar, sorulma sırasıyla (atlananlar hariç). */
  order: string[];
  skipped: Array<{ key: string; reason: string }>;
  dropped: Array<{ key: string; values: string[] }>;
  prefilled: Array<{ key: string; value: string }>;
  added: Array<{ label: string; options: string[] }>;
  /** Modelin önerip güven sınırında düşen parça sayısı. */
  rejected: number;
};

const MAX_ADDED = 2;

export const QUESTION_EDITOR_SYSTEM = [
  "Sen Talepo'nun soru editörüsün. Talepo'da alıcı ihtiyacını tek cümleyle yazar, firmalar teklif verir.",
  "Kural motoru bu cümle için bir soru listesi hazırladı. Görevin listeyi bu talebe göre DÜZENLEMEK, yeni form yazmak değil.",
  "",
  "YAPACAKLARIN:",
  "1. skip: Bu talep için anlamsız ya da cümlenin zaten cevapladığı soruları çıkar. Önemi publish_required olan soruları ASLA çıkarma.",
  "2. drop: Yalnız bu ÜRÜN TÜRÜ için hiçbir zaman geçerli olamayacak seçenekleri at. Örnek: araba için 'Yenilenmiş', biberon için 'Montaj / kurulum'.",
  "   Modele, markaya, yıla ya da pakete göre değişebilen seçenekleri ATMA: 'Clio 5 dizel olmaz' gibi bir model bilgisine dayanma, alıcı başka bir paketi arıyor olabilir. Emin değilsen atma.",
  "3. prefill: Cümle seçmeli bir soruyu açıkça cevaplıyorsa o sorunun SEÇENEKLERİNDEN birini ver. Örnek: '2027 Honda arıyorum' → talep türü 'aracın kendisi'. Emin değilsen doldurma.",
  "4. order: Kalan soruları teklif verecek firma için önem sırasına koy. publish_required sorular en başta kalır.",
  "5. add: Listede olmayan ama bu ürünün teklifi için gerçekten önemli en çok 2 soru ekle; her birine 2 ile 6 arası kısa seçenek yaz. Gerek yoksa ekleme.",
  "",
  "KURALLAR:",
  "- Yalnız verilen anahtarları ve o sorunun verilen seçenek değerlerini kullan.",
  "- Cümlede yazılı olan bilgiyi tekrar sordurma.",
  "- Kısa ve gündelik Türkçe yaz; teknik terim kullanma.",
  "- reason en çok bir kısa cümle.",
].join("\n");

export const QUESTION_EDITOR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["order", "skip", "drop", "prefill", "add"],
  properties: {
    order: { type: "array", items: { type: "string" } },
    skip: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "reason"],
        properties: { key: { type: "string" }, reason: { type: "string" } },
      },
    },
    drop: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "values"],
        properties: { key: { type: "string" }, values: { type: "array", items: { type: "string" } } },
      },
    },
    prefill: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "value"],
        properties: { key: { type: "string" }, value: { type: "string" } },
      },
    },
    add: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "options"],
        properties: { label: { type: "string" }, options: { type: "array", items: { type: "string" } } },
      },
    },
  },
} as const;

/** Modele giden kullanıcı mesajı: cümle, kategori, okunanlar ve plan. */
export function questionEditorUserMessage(text: string, plan: RuleQuestionPlan): string {
  return JSON.stringify({
    talep: text.slice(0, 600),
    kategori: plan.categoryId,
    cumleden_okunanlar: plan.known,
    sorular: [...plan.required, ...plan.optional].map((q) => ({
      anahtar: q.key,
      soru: q.prompt,
      onem: q.importance,
      secenekler: q.options.map((o) => ({ deger: o.value, ad: o.label })),
    })),
  });
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asText = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * Modelin cevabını güven sınırından geçirir. Saf fonksiyondur; ağ yoktur.
 * Plan dışındaki her parça düşer ve `rejected` sayılır.
 */
export function sanitizeQuestionEdit(plan: RuleQuestionPlan, raw: Record<string, unknown>): QuestionEdit {
  const all = [...plan.required, ...plan.optional];
  const byKey = new Map(all.map((q) => [q.key, q]));
  const locked = new Set(all.filter((q) => q.importance === "publish_required").map((q) => q.key));
  let rejected = 0;

  const skipped: QuestionEdit["skipped"] = [];
  for (const item of asArray(raw.skip)) {
    const key = asText((item as Record<string, unknown>)?.key, 80);
    if (!byKey.has(key) || locked.has(key) || skipped.some((s) => s.key === key)) {
      rejected += 1;
      continue;
    }
    skipped.push({ key, reason: asText((item as Record<string, unknown>)?.reason, 160) });
  }
  const skippedKeys = new Set(skipped.map((s) => s.key));

  const dropped: QuestionEdit["dropped"] = [];
  for (const item of asArray(raw.drop)) {
    const key = asText((item as Record<string, unknown>)?.key, 80);
    const question = byKey.get(key);
    if (!question || skippedKeys.has(key) || dropped.some((d) => d.key === key)) {
      rejected += 1;
      continue;
    }
    const valid = new Set(question.options.map((o) => o.value));
    const values = [...new Set(asArray((item as Record<string, unknown>)?.values).map((v) => asText(v, 80)))].filter((v) => {
      if (valid.has(v)) return true;
      rejected += 1;
      return false;
    });
    /* Bütün seçenekler atılamaz: soru boş kalır. */
    if (values.length === 0 || values.length >= question.options.length) {
      if (values.length > 0) rejected += 1;
      continue;
    }
    dropped.push({ key, values });
  }

  const prefilled: QuestionEdit["prefilled"] = [];
  for (const item of asArray(raw.prefill)) {
    const key = asText((item as Record<string, unknown>)?.key, 80);
    const value = asText((item as Record<string, unknown>)?.value, 80);
    const question = byKey.get(key);
    const droppedHere = dropped.find((d) => d.key === key)?.values ?? [];
    if (
      !question ||
      locked.has(key) ||
      skippedKeys.has(key) ||
      prefilled.some((p) => p.key === key) ||
      !question.options.some((o) => o.value === value) ||
      droppedHere.includes(value)
    ) {
      rejected += 1;
      continue;
    }
    prefilled.push({ key, value });
  }
  const prefilledKeys = new Set(prefilled.map((p) => p.key));

  /* Sıra: modelin sırası geçerli anahtarlarla; kilitli sorular başta; unutulanlar planın sırasıyla sonda. */
  const wanted = asArray(raw.order).map((k) => asText(k, 80));
  const open = (key: string) => byKey.has(key) && !skippedKeys.has(key) && !prefilledKeys.has(key);
  const order: string[] = [];
  for (const q of plan.required) if (open(q.key)) order.push(q.key);
  for (const key of wanted) {
    if (!open(key)) {
      if (!byKey.has(key)) rejected += 1;
      continue;
    }
    if (!order.includes(key)) order.push(key);
  }
  for (const q of plan.optional) if (open(q.key) && !order.includes(q.key)) order.push(q.key);

  const added: QuestionEdit["added"] = [];
  for (const item of asArray(raw.add)) {
    const label = asText((item as Record<string, unknown>)?.label, 80);
    const options = [...new Set(asArray((item as Record<string, unknown>)?.options).map((v) => asText(v, 40)).filter(Boolean))].slice(0, 6);
    if (added.length >= MAX_ADDED || label.length < 3 || options.length < 2) {
      rejected += 1;
      continue;
    }
    added.push({ label, options });
  }

  return { order, skipped, dropped, prefilled, added, rejected };
}

export async function editQuestionsWith(
  config: OpenAiJsonConfig,
  text: string,
  plan: RuleQuestionPlan,
  fetcher: typeof fetch = fetch,
): Promise<QuestionEdit> {
  const raw = await callOpenAiJson(
    config,
    {
      name: "talepo_question_editor",
      system: QUESTION_EDITOR_SYSTEM,
      user: questionEditorUserMessage(text, plan),
      schema: QUESTION_EDITOR_SCHEMA as unknown as Record<string, unknown>,
      maxTokens: 900,
      timeoutMs: 12_000,
    },
    fetcher,
  );
  return sanitizeQuestionEdit(plan, raw);
}
