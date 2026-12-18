import { createHash } from "node:crypto";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import { containsBlockedContactInfo } from "@/lib/membership/contact-filter";
import { costComparisonWarning, readOfferCost } from "@/lib/offer/offer-cost";
import { publicRequestWhere } from "@/server/request/public-visibility";
import { AiToolUnavailable, callOpenAiJson, type OpenAiJsonConfig } from "@/server/ai/openai-json-core";

const key = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(v);

export function parseComparison(value: unknown, userId: string) {
  if (!value || typeof value !== "object") return null;
  const { id, maxCost, requestId, offerIds } = value as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
    || maxCost !== MAIRA_COSTS.offer_compare || !key(requestId) || !Array.isArray(offerIds)
    || offerIds.length < 2 || offerIds.length > 4 || !offerIds.every(key) || new Set(offerIds).size !== offerIds.length) return null;
  const hash = createHash("sha256").update(JSON.stringify(["offer-compare-v1",userId,id.toLowerCase()])).digest("hex");
  const reservation = [hash.slice(0,8),hash.slice(8,12),"5"+hash.slice(13,16),"a"+hash.slice(17,20),hash.slice(20,32)].join("-");
  return { reservation, maxCost, requestId, offerIds };
}

export function ownedComparisonWhere(userId: string, requestId: string, now: Date) {
  return { ...publicRequestWhere(now), id: requestId, createdById: userId };
}

type Row = {
  id: string; amount: unknown; currency: string; deliveryDays: number | null;
  status: string; validUntil: Date | null; isModerationHidden: boolean;
  negotiations: {status: string}[]; priceObservations: {metadata: unknown}[];
};

/** Keep ids, text, metadata, bid amounts and counterparty details on the server.
 * The model sees only verified relative facts and short controlled categories. */
export function compareFacts(offerIds: string[], rows: Row[], quantity: string | null, responseTime: boolean, now: Date) {
  if (rows.length !== offerIds.length || rows.length < 2 || rows.length > 4 ||
    new Set(offerIds).size !== offerIds.length || new Set(rows.map(o=>o.currency)).size !== 1) return null;
  const ordered = [];
  for (const id of offerIds) {
    const row = rows.find(o => o.id === id);
    if (!row || row.isModerationHidden || !["SUBMITTED","VIEWED"].includes(row.status) ||
      (row.validUntil && row.validUntil <= now) || !(Number(row.amount)>0) || !Number.isFinite(Number(row.amount))) return null;
    ordered.push({ ...row, amount: Number(row.amount), cost: readOfferCost(row) });
  }
  const warning = costComparisonWarning(ordered, quantity);
  const minimum = Math.min(...ordered.map(o => o.amount));
  const times = ordered.map(o=>o.deliveryDays);
  const timeMin = times.every((n): n is number => n != null && n >= 0) ? Math.min(...times) : null;
  const facts = ordered.map((o,i) => {
    const negotiated = o.negotiations.some(n => n.status === "ACCEPTED" || n.status === "PENDING");
    const cost = negotiated ? null : o.cost;
    return {
      label: "ABCD"[i],
      bestTotal: !warning && o.amount === minimum,
      fastest: timeMin !== null && o.deliveryDays === timeMin,
      days: o.deliveryDays,
      vatKnown: !!cost && (cost.terms.vat === "INCLUDED" || cost.addedVatCents !== null),
      shippingKnown: !!cost && (cost.terms.shipping === "INCLUDED" || cost.terms.shippingCents !== null),
      scope: cost?.terms.scope ?? "UNKNOWN", negotiated,
    };
  });
  return { warning, time: responseTime ? "Dönüş süresi" : "Teslim süresi", facts };
}

const schema = {
  type: "object", additionalProperties: false, required: ["summary","risks","question"],
  properties: {
    summary: {type:"string"}, risks:{type:"array",items:{type:"string"}}, question:{type:"string"},
  },
};
const system = "Talepo satın alma danışmanısın. Verilen teklifleri kısa Türkçe ve siz diliyle değerlendir. "
  + "summary tek cümlelik bir kıyas önerisi, risks bir veya iki somut kontrol önerisi, question satıcıya gönderilebilecek tek pazarlık sorusu. "
  + "Yalnız veriden yararlan. Bilinmeyen bedel dahil sayılmaz. Kapsam, KDV, nakliye veya sürenin hangisinin teyidi gerekiyorsa ona odaklan. "
  + "Sayı, fiyat, yüzde, para birimi, teklif harfi, kişi, iletişim, sıralama veya kesin sonuç yazma. Sayısal kıyası uygulama ekler.";

function safe(value: unknown, max: number) {
  const s = typeof value === "string" ? value.normalize("NFKC").replace(/\s+/gu, " ").trim() : "";
  if (s.length < 5 || s.length > max || containsBlockedContactInfo(s) ||
    /[\d<>%₺€$£@]|https?:|www\.|\b(?:TL|USD|EUR|GBP|yüzde|lira|euro|dolar)\b|en (?:ucuz|hızlı|uygun)|garanti edi|kesinlikle|\b[A-D]\s+teklifi/iu.test(s)) {
    throw new AiToolUnavailable("invalid");
  }
  return s;
}

export async function compareWith(config: OpenAiJsonConfig, data: NonNullable<ReturnType<typeof compareFacts>>, send: typeof fetch) {
  if (config.baseUrl && config.baseUrl.replace(/\/+$/u, "") !== "https://api.openai.com/v1") throw new AiToolUnavailable("disabled");
  const prompt = { name: "talepo_offer_compare", system, schema, user: JSON.stringify(data), maxTokens: 800, timeoutMs: 20000 };
  // 3,200 bytes + 800 framing tokens and 800 output tokens at $1/$5 per million.
  if (Buffer.byteLength(JSON.stringify(prompt)) > 3200) throw new AiToolUnavailable("invalid");
  const raw = await callOpenAiJson({ ...config, model: "gpt-6.1-terra", reasoningEffort: "low" }, prompt, send);
  if (!Array.isArray(raw.risks) || raw.risks.length < 1 || raw.risks.length > 3) throw new AiToolUnavailable("invalid");
  const question = safe(raw.question,240);
  if (!question.endsWith("?")) throw new AiToolUnavailable("invalid");
  const risks = raw.risks.map(r => safe(r,180));
  const labels = (rows: typeof data.facts) => rows.map(f => f.label).join(", ");
  const fastest = data.facts.filter(f=>f.fastest);
  const lowest = data.facts.filter(f=>f.bestTotal);
  const summary = [data.warning ?? ("Bildirilen en düşük toplam " + labels(lowest) + " teklifinde."),
    fastest.length ? data.time + " en kısa olan " + labels(fastest) + " (" + fastest[0].days + " gün)." : "",
    safe(raw.summary,300)].filter(Boolean).join(" ");
  for (const f of data.facts) {
    const gaps = [!f.vatKnown && "KDV", !f.shippingKnown && "nakliye", f.scope !== "FULL" && "iş kapsamı",
      f.days === null && data.time.toLocaleLowerCase("tr-TR")].filter(Boolean);
    if (gaps.length) risks.unshift(f.label + " için " + gaps.join(", ") + " ayrıntılarını teyit edin.");
  }
  return { summary, risks, question };
}
