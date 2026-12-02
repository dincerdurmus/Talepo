/**
 * SAYFANIN GÖSTERDİĞİ TALEP, TEK KURUCU (2026-12-02).
 *
 * Bir cümle yazıldığında /talep sayfasının gösterdiği dört şeyi, sayfanın
 * çağırdığı aynı fonksiyonlarla kurar: başlık, açıklamanın açılış cümlesi, kök
 * ve kart alanları. Cümle önce ekranın yazdığı biçime çevrilir
 * (`formatBudgetNumbersInText`); motor canlıda cümleyi o hâliyle okur.
 *
 * Kart dökümü (`verify-request-card-snapshot-v1`) ve kurucu kuralları
 * (`verify-founder-request-rules-v1`) aynı kurucuyu ve aynı cümle listesini
 * kullanır; ikinci kopya bırakılmaz.
 */

import { composeProfessionalDescription, composeRequestTitle, resolveSuggestedRequestTitle } from "../../src/lib/ai/request-text-composer";
import { resolveRequestCategory } from "../../src/lib/request-category-engine";
import { composeNaturalRequestText } from "../../src/lib/request-composer";
import { syncFromText } from "../../src/lib/request-composer/sync";
import { formatBudgetNumbersInText } from "../../src/lib/request-composer/v2/answer-apply-plan";
import { titleSubjectFromFields } from "../../src/lib/request-composer/v2/request-card-model";
import { resolveSchemaCategory } from "../../src/lib/request-understanding/activation-bridge";
import * as coverage from "../fixtures/category-coverage-v1";
import { categoryScenarios } from "../fixtures/category-real-scenarios-v1";
import { FRESH_HOLDOUT_2026_11_27 } from "../fixtures/fresh-holdout-2026-11-27";

/** Canlıda görülen ya da bir düzeltmenin sınadığı cümleler; korpuslarda yoklar. */
export const SEEN_LIVE = ["tv sehpası", "karton çanta", "5000 adet karton çanta", "okul çantası", "harici disk 2 tb", "oto ekspertiz yaptıracağım", "dalgıç pompa 2 hp", "telefon kılıfı", "bebek arabası", "tv ünitesi", "oyuncu koltuğu", "kahve makinesi", "çocuk odası takımı", "araba koltuğu", "bahçe hortumu", "mutfak robotu", "laptop sehpası", "telefon tutucu", "bilgisayar masası", "oyun konsolu", "çalışma masası", "kedi maması", "köpek tasması", "duvar saati", "masa lambası", "banyo dolabı", "mutfak dolabı", "kitap kılıfı", "araba paspası", "bisiklet kaskı", "spor ayakkabı", "yatak örtüsü", "kapı kolu", "pencere perdesi", "balkon masası", "ofis koltuğu", "tablet kılıfı", "kamera çantası", "bebek bezi", "çocuk bisikleti", "su pompası", "yağ filtresi", "hava filtresi 20 adet", "100 adet rulman", "disk", "kapak", "pompa lazım", "filtre arıyorum", "çanta", "30 adet sırt çantası", "valiz", "cüzdan", "100 adet Rulman arıyorum", "sırt çantası 30 litre", "50 adet harici disk", "kapak parçası", "yedek parça arıyorum", "Torna tezgahı için yedek parça arıyorum", "araba yıkama yaptıracağım", "oto döşeme deri koltuk kaplama", "Lazer kesim makinesi arıyorum", "biberon seti", "masa örtüsü", "makyaj masası aynalı", "nemlendirme pompası", "20 adet akü lazım"];

export type RequestView = { title: string; opening: string; root: string; sure: boolean; fields: Record<string, string>; rawText: string; state: ReturnType<typeof syncFromText>["state"] };

/** Sayfanın başlık ve açıklama için verdiği girdilerin aynısı; cümle ekranın yazdığı biçimde okunur. */
export function produceRequestView(typed: string): RequestView {
  const rawText = formatBudgetNumbersInText(typed);
  const state = syncFromText(null, rawText).state;
  const categoryId = state.categoryId ?? "";
  const category = resolveRequestCategory(categoryId, undefined);
  const fields: Record<string, string> = {};
  for (const [key, field] of Object.entries(state.fields ?? {})) {
    if (field?.kind === "VALUE" && field.value) fields[key] = String(field.value);
  }
  const autoTitle = composeRequestTitle({ categoryId, rawText, attributes: fields, fieldValues: fields, city: fields.city ?? "", fields: category?.fields });
  const composedText = (state.lastComposedText ?? composeNaturalRequestText(state)).trim();
  const title = resolveSuggestedRequestTitle({ categoryId, rawText, composedText, autoTitle, yearValues: {},
    resolvedPlace: fields.city ?? "", subject: titleSubjectFromFields(state.fields) });
  const opening = (composeProfessionalDescription({ categoryId, rawText, attributes: fields, city: fields.city ?? "",
    fields: category?.fields, fieldValues: fields,
    commonDraft: { title, quantity: fields.quantity ?? "", city: fields.city ?? "", delivery: "", budget: fields.budget ?? "" } }).split("\n")[0] ?? "").trim();
  const schema = resolveSchemaCategory(state.understanding);
  return { title, opening, root: schema.categoryId ?? "", sure: Boolean(schema.confident), fields, rawText, state };
}

const texts: string[] = [...SEEN_LIVE];
for (const value of Object.values(coverage)) {
  if (!Array.isArray(value)) continue;
  for (const row of value as { text?: unknown; input?: unknown; rawInput?: unknown }[]) {
    const text = row?.text ?? row?.input ?? row?.rawInput;
    if (typeof text === "string") texts.push(text);
  }
}
for (const row of FRESH_HOLDOUT_2026_11_27) texts.push(row[1]);
for (const row of categoryScenarios) texts.push(row.text);


/** Ölçülen cümleler: canlıda görülenler, 108 kapsam senaryosu, 473 taze cümle, 156 gerçek senaryo. */
export const REQUEST_VIEW_CORPUS: string[] = [...new Set(texts.filter(Boolean))];
