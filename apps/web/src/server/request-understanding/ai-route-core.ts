import { createHmac } from "node:crypto";

import { getRootTaxonomyNodes, listAllTaxonomyNodes } from "@/lib/taxonomy";
import { REQUEST_CATEGORIES } from "@/lib/request-category-engine";
import { emitAiUsage, readOpenAiUsage } from "@/server/ai/usage-sink";

/**
 * YAPAY ZEKÂ İLE KÖK OKUMA (kurucu, 2026-12-02: "çoğu şeyde emin olmalıyız;
 * müşterinin ne yazdığını, nereye yönlendireceğimizi ve hangi soruları
 * sormamız gerektiğini gerçekten bilecek bir kod yaz").
 *
 * Kurallı motor kalır ve önce o okur. Bu modül, sitede zaten canlı olan
 * OpenAI bağlantısıyla (`TALEPO_LUNA_*`) cümlenin hangi ana kategoriye ait
 * olduğunu, ne istendiğini ve istenen şeyin adını okur. Model yalnız
 * Talepo'nun kendi kök listesinden seçebilir; listede olmayan cevap "yok"
 * sayılır. Kapsam kararları (yasaklı ürün, ilaç, satış ilanı) burada
 * VERİLMEZ, onlar kurallı motorda kalır.
 *
 * Maliyet sınırı: aynı cümle bir kez okunur (bellek önbelleği) ve günlük
 * toplam çağrı sayısı tavanlıdır; tavan dolunca okuma yapılmaz, sayfa
 * kurallı motorla devam eder.
 */

export type AiRouteVerdict = {
  categoryId: string | null;
  requestKind: "product" | "part" | "service" | "property" | "vehicle" | "none";
  product: string | null;
  confidence: "high" | "medium" | "low";
  reason: string;
};

const DAILY_CALL_CAP = Number(process.env.TALEPO_AI_ROUTE_DAILY_CAP ?? "3000") || 3000;
/**
 * BAĞLANTI DÜŞERSE SİTE DÜŞMEZ (kurucu, 2026-12-03: "yapay zekâ çökerse
 * sitemiz de çökmüş olacak mı?"). Okuma hiçbir zaman beklenen bir adım
 * değildir: hata, zaman aşımı ya da tavan "okuma yok" demektir ve sayfa
 * kurallı motorla devam eder. Üst üste üç hatadan sonra iki dakika hiç
 * çağrı yapılmaz; böylece düşmüş bir bağlantı her talepte zaman aşımı
 * beklenerek yoklanmaz.
 */
const TIMEOUT_MS = 6_000;
const BREAKER_FAILURES = 3;
const BREAKER_OPEN_MS = 120_000;
let consecutiveFailures = 0;
let breakerOpenUntil = 0;
const CACHE_LIMIT = 2000;
const cache = new Map<string, AiRouteVerdict>();
let day = "";
let callsToday = 0;

/** Yalnız testler için: önbelleği, günlük sayacı ve kesiciyi sıfırlar. */
export function resetAiRouteStateForTests(): void {
  cache.clear();
  day = "";
  callsToday = 0;
  consecutiveFailures = 0;
  breakerOpenUntil = 0;
}

export class AiRouteUnavailable extends Error {
  constructor(public readonly code: "disabled" | "budget" | "unavailable" | "invalid") {
    super(code);
    this.name = "AiRouteUnavailable";
  }
}

function rootList(): Array<{ id: string; label: string; families: string[] }> {
  const labels = new Map(REQUEST_CATEGORIES.map((category) => [category.id, category.label]));
  const nodes = listAllTaxonomyNodes();
  return getRootTaxonomyNodes().map((root) => ({
    id: root.categoryId,
    label: labels.get(root.categoryId) ?? root.canonicalName,
    families: [
      ...new Set(
        nodes
          .filter((node) => node.categoryId === root.categoryId && (node.nodeType === "SUBCATEGORY" || node.nodeType === "GROUP"))
          .map((node) => node.canonicalName),
      ),
    ].slice(0, 40),
  }));
}

let promptCache: { prompt: string; ids: string[] } | null = null;

function routePrompt(): { prompt: string; ids: string[] } {
  if (promptCache) return promptCache;
  const roots = rootList();
  const lines = roots.map((root) => `- ${root.id} (${root.label}): ${root.families.join(", ")}`);
  const prompt = [
    "Sen Talepo'nun taleplerini okuyan asistansın. Görevin: alıcının cümlesini okuyup cümlede talep edilen ürünü ve özelliklerini (2.el, sıfır gibi durumunu, renk ve diğer özellikleri) anlayıp belirlemek ve asıl ürünü anlayıp sadece o ürünün hangi kategoriye gideceğine karar vermek.",
    "Yalnız aşağıdaki kategorilerden birini seç. Hiçbiri uymuyorsa ya da cümle bir talep değilse category_id \"none\" olsun.",
    "",
    "KATEGORİLER (id, ad, içerdiği aileler):",
    ...lines,
    "",
    "KURALLAR:",
    "- Karar istenen şeye göre verilir, cümlede geçen her sözcüğe göre değil. \"tv sehpası\" bir mobilyadır, televizyon değildir; \"bebek arabası\" bir bebek ürünüdür, otomobil değildir.",
    "- Bir aracın parçası, lastiği, aküsü, bakımı ve araç kiralama otomotivdir. Ev ve iş yeri satış ve kiralaması emlaktır.",
    "- Ustalık, tamir, temizlik, nakliye, organizasyon, tasarım ve web sitesi yaptırmak hizmettir; bir cihazın kendi servisi ise o cihazın kategorisinde kalabilir.",
    "- Yer adı, bütçe, adet, ölçü, renk ve durum (sıfır, ikinci el) kategoriyi değiştirmez.",
    /* Kurucunun açık küme kararı (2026-12-03 ölçümünde model bunları bir köke koymaya çalıştı). */
    "- Şu ÜRÜNLER bu kategorilerin hiçbirine girmez, category_id \"none\" olsun: ev tekstili (nevresim, halı, kilim, havlu, battaniye, yorgan, perde), yapı malzemesi (çimento, inşaat demiri, tuğla, kum, çakıl, hazır beton, boya, laminat parke), giyim ve ayakkabı, gıda, yakıt, hayvan ve evcil hayvan ürünleri, kozmetik, spor ve hobi ürünleri, bilet ve tatil. Bunların hizmeti (halı yıkama, boya badana, parke döşeme) hizmettir.",
    "- Emin değilsen düşük güven ver; tahminini güçlü gösterme.",
    "",
    "ÇIKTI: category_id, request_kind (product, part, service, property, vehicle, none), product (istenen şeyin kişinin kendi sözcükleriyle kısa adı ya da null), confidence (high, medium, low), reason (en çok bir cümle).",
  ].join("\n");
  promptCache = { prompt, ids: roots.map((root) => root.id) };
  return promptCache;
}

function normalize(text: string): string {
  return text.trim().toLocaleLowerCase("tr-TR").replace(/\s+/gu, " ").slice(0, 600);
}

function spend(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    callsToday = 0;
  }
  if (callsToday >= DAILY_CALL_CAP) throw new AiRouteUnavailable("budget");
  callsToday += 1;
}

export type AiRouteConfig = {
  enabled: boolean;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  reasoningEffort?: "none" | "low" | "medium" | "high";
};

export async function readRequestRouteWith(
  config: AiRouteConfig,
  text: string,
  fetcher: typeof fetch = fetch,
): Promise<AiRouteVerdict> {
  const key = normalize(text);
  if (key.length < 2) throw new AiRouteUnavailable("invalid");
  const cached = cache.get(key);
  if (cached) return cached;
  if (!config.enabled || config.apiKey.length < 10) throw new AiRouteUnavailable("disabled");
  if (Date.now() < breakerOpenUntil) throw new AiRouteUnavailable("unavailable");
  spend();
  const { prompt, ids } = routePrompt();
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["category_id", "request_kind", "product", "confidence", "reason"],
    properties: {
      category_id: { type: "string", enum: [...ids, "none"] },
      request_kind: { type: "string", enum: ["product", "part", "service", "property", "vehicle", "none"] },
      product: { type: ["string", "null"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      reason: { type: "string" },
    },
  };
  const body: Record<string, unknown> = {
    model: config.model?.trim() || "gpt-6-luna",
    messages: [
      { role: "system", content: prompt },
      { role: "user", content: text.slice(0, 600) },
    ],
    max_completion_tokens: 600,
    stream: false,
    store: false,
    response_format: { type: "json_schema", json_schema: { name: "talepo_route", strict: true, schema } },
  };
  /* Kök okuma kısa bir karardır; yapılandırma akıl yürütmeyi kapatmadıysa düşük düzeyde istenir. */
  if (config.reasoningEffort !== "none") body.reasoning_effort = "low";
  let parsed: Record<string, unknown>;
  const startedAt = Date.now();
  const model = String(body.model);
  let usage = readOpenAiUsage(null);
  try {
    const base = (config.baseUrl || "https://api.openai.com/v1").replace(/\/+$/u, "");
    const response = await fetcher(`${base}/chat/completions`, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new AiRouteUnavailable("unavailable");
    const json = (await response.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    /* Maliyet kaydı (kurucu, 2026-12-03). */
    usage = readOpenAiUsage(json);
    const content = json.choices?.[0]?.message?.content;
    parsed = typeof content === "string" ? (JSON.parse(content) as Record<string, unknown>) : {};
    emitAiUsage({ feature: "talepo_route", model, ...usage, ok: true, durationMs: Date.now() - startedAt });
  } catch (error) {
    emitAiUsage({ feature: "talepo_route", model, ...usage, ok: false, durationMs: Date.now() - startedAt });
    consecutiveFailures += 1;
    if (consecutiveFailures >= BREAKER_FAILURES) {
      breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
      consecutiveFailures = 0;
    }
    if (error instanceof AiRouteUnavailable) throw error;
    throw new AiRouteUnavailable("unavailable");
  }
  consecutiveFailures = 0;
  const categoryId = typeof parsed.category_id === "string" && ids.includes(parsed.category_id) ? parsed.category_id : null;
  const kinds = ["product", "part", "service", "property", "vehicle", "none"] as const;
  const verdict: AiRouteVerdict = {
    categoryId,
    requestKind: kinds.includes(parsed.request_kind as (typeof kinds)[number]) ? (parsed.request_kind as AiRouteVerdict["requestKind"]) : "none",
    product: typeof parsed.product === "string" && parsed.product.trim() ? parsed.product.trim().slice(0, 120) : null,
    confidence: parsed.confidence === "high" || parsed.confidence === "medium" ? parsed.confidence : "low",
    reason: typeof parsed.reason === "string" ? parsed.reason.slice(0, 240) : "",
  };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, verdict);
  return verdict;
}

/**
 * Okumanın imzası: yayın kapısı istemcinin "yapay zekâ böyle dedi" sözüne
 * güvenmez, bu imzayı doğrular. İmza metne ve köke bağlıdır; başka bir
 * cümleye ya da köke taşınamaz.
 */
export function signRouteVerdict(text: string, categoryId: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? "";
  return createHmac("sha256", `talepo-route:${secret}`).update(`${normalize(text)}\n${categoryId}`).digest("hex").slice(0, 32);
}

/**
 * ÜRÜN ADININ İMZASI (kurucu, 2026-12-03: yapay zekânın doğru bildiğini bizim
 * motor öğrensin). Öğrenme listesine yalnız modelin bu cümle ve bu kök için
 * gerçekten söylediği ürün adı yazılır; istemci başka bir ad uyduramaz.
 */
export function signRouteProduct(text: string, categoryId: string, product: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? "";
  return createHmac("sha256", `talepo-route-product:${secret}`)
    .update(`${normalize(text)}\n${categoryId}\n${product.trim().toLocaleLowerCase("tr-TR")}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyRouteProduct(text: string, categoryId: string, product: string, signature: unknown): boolean {
  if (typeof signature !== "string" || signature.length !== 32 || !process.env.NEXTAUTH_SECRET) return false;
  return signRouteProduct(text, categoryId, product) === signature;
}

/**
 * "ÇOK EMİN" İMZASI (kurucu, 2026-12-06: kural motoru emin değilken yapay zekâ
 * çok eminse kategoriyi yapay zekâ belirler). Kök imzası yalnız "yapay zekâ bu
 * kökü söyledi" der; güveni taşımaz. İstemci düşük güvenli bir okumayı "yüksek"
 * diye gönderemesin diye yüksek güven ayrı bir anahtarla imzalanır ve yalnız
 * model gerçekten "high" dediğinde üretilir.
 */
export function signRouteVerdictHigh(text: string, categoryId: string): string {
  const secret = process.env.NEXTAUTH_SECRET ?? "";
  return createHmac("sha256", `talepo-route-high:${secret}`).update(`${normalize(text)}\n${categoryId}`).digest("hex").slice(0, 32);
}

export function verifyRouteVerdictHigh(text: string, categoryId: string, signature: unknown): boolean {
  if (typeof signature !== "string" || signature.length !== 32 || !process.env.NEXTAUTH_SECRET) return false;
  return signRouteVerdictHigh(text, categoryId) === signature;
}

export function verifyRouteVerdict(text: string, categoryId: string, signature: unknown): boolean {
  if (typeof signature !== "string" || signature.length !== 32 || !process.env.NEXTAUTH_SECRET) return false;
  return signRouteVerdict(text, categoryId) === signature;
}
