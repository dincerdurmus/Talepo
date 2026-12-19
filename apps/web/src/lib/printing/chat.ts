import { syncFromText } from "@/lib/request-composer/sync";
import type { CanonicalRequestState } from "@/lib/request-composer/types";
import { resolveHybridQuestions } from "@/lib/request-composer/questions";
import { isRemoteLocationAnswer, remoteLocationAllowed } from "@/lib/request-composer/remote-location";
import { getCategoryById } from "@/lib/request-category-engine";
import { findProvinceAndDistrictInText, textMentionsPlace, TURKEY_PROVINCES } from "@/lib/geo/turkey-districts";
import { products } from "./catalog";
import { printingDetails, requestedOperations, type DetailPrompt } from "./followups";
import { parsePrintJob } from "./match";
import { reviseChatText } from "./chat-text";
import { canonicalKey, clarifiedInput, generalAnswers, isSubject, namesNeed, optionValue, refreshQuestions } from "./general-questions";
import { formatBudgetAnswer } from "@/lib/request-composer/v2/answer-apply-plan";
import { isBudgetSatisfiedForPublish } from "@/lib/request-composer/v2/global-core-profile";
import { isPurchaseQuantityComplete, normalizePurchaseQuantity } from "@/lib/request-composer/application-fields";
import { jobUnits, type JobUnit, type PrintJob, type PrintProduct } from "./types";

export type ChatAnswer = { key: string; value: string; label: string; display: string };
export type ChatDraft = {
  userNote?: string;
  assistantReplies?: import("@/lib/request-assistant-contract").AssistantTurn[];
  text: string; details: string; job?: PrintJob; budget?: string; city?: string; district?: string;
  categoryId?: string; categorySelected?: boolean; subcategorySlug?: string;
  answers?: ChatAnswer[]; quantity?: string; delivery?: string;
};
type Kind = "product" | "amount" | "location" | "time" | "partner" | "detail" | "general" | "budget";
export type Turn = DetailPrompt & {
  kind: Kind; requireDistrict?: boolean; initialCity?: string; optional?: boolean; opening?: boolean;
  options?: { label: string; value: string }[];
  guided?: boolean; placeholder?: string;
};
export type Reply = { prompt: Turn; answer: string; seeded?: boolean; original?: string };
export type Conversation = {
  text: string;
  category: string | null;
  categoryName: string;
  placePrompt: Turn;
  budgetPrompt: Turn;
  source?: CanonicalRequestState;
  categorySelected?: boolean;
  general: Turn[];
  blocked: boolean;
  replies: Reply[];
};
export const fold = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const catalog = new Map(products.map(p => [p.name, p]));
const aliases: Record<string, string[]> = {
  "kartvizit": ["kart vizit"], "ip-sapli-karton-veya-kraft-canta": ["kraft canta", "karton canta"],
  "ayri-kapakli-sivama-kutu": ["sivama kutu", "sert kutu", "mukavva kutu"],
  "kilitli-e-ticaret-kutusu": ["kargo kutusu", "oluklu kutu", "e ticaret kutusu"],
  "gecme-kapakli-urun-kutusu": ["karton kutu", "katlanir kutu"],
  "otomatik-tabanli-kutu": ["otomatik tabanli", "otomatik dip"],
  "rulo-etiket": ["ruloda etiket"], "tabaka-etiket": ["yaprak etiket"],
  "urun-katalogu": ["katalog"], "kagit-afis": ["afis baski"], "vinil-branda": ["branda"],
  "selefon-kaplama": ["fason selefon", "selefon yaptir", "selefon cektir", "selefon kaplat"],
  "kalipli-kesim": ["fason kesim", "sadece kesim", "bicakli kesim"],
  "kutu-bicak-izi-cizimi": ["bicak izi cizimi"], "dik-duran-poset-doypack": ["doypack"],
  "katlamali-brosur": ["brosur"], "kutu-katlama-ve-yapistirma": ["kutu yapistirma"],
};
const ambiguous = new Set(["kupa", "kase", "sapka", "anahtarlik", "menu", "magnet", "rozet"]);
const terms = products.map(p => ({p, tokens:[fold(p.name), ...(aliases[p.id] ?? [])]}));
// A catalogue lookup supplies buttons only. It cannot change the category assigned
// by the existing composer or create a print job without a product choice.
function namedProducts(text: string): PrintProduct[] {
  const s=" "+fold(text)+" ";
  const printContext = /\b(?:matbaa|baski\w*|bastir\w*|logo\w*|promosyon\w*|kisiye ozel)\b/.test(s);
  const found = terms.filter(({p,tokens}) =>
    (!ambiguous.has(p.id) || printContext) &&
    tokens.some(t=>s.includes(" "+t+" ") || (/(?:tir|kaplat)$/.test(t) && s.includes(" "+t)))
  );
  return found.sort((a,b)=>b.p.name.length-a.p.name.length).map(x=>x.p);
}

export function productHints(text: string): PrintProduct[] {
  const names = namedProducts(text);
  if (names.length) return names.slice(0,5);
  const s = fold(text);
  const family = /\bkutu(su|lar|ya)?\b/.test(s) ? ["gecme-kapakli-urun-kutusu","ayri-kapakli-sivama-kutu","kilitli-e-ticaret-kutusu"]
    : /\bcanta(si)?\b/.test(s) ? ["ip-sapli-karton-veya-kraft-canta","bukum-kagit-sapli-canta","bez-canta"]
    : /\betiket(i|ler)?\b/.test(s) ? ["rulo-etiket","tabaka-etiket","hazir-etiket-uygulama"]
    : /\bselefon\b/.test(s) ? ["selefon-kaplama","selefon-filmi"]
    : /\b(?:matbaa isciligi|fason baski|fason iscilik)\b/.test(s)
      ? ["fason-tabaka-baski","kalipli-kesim","selefon-kaplama","fason-ciltleme","fason-sivama"] : [];
  return family.map(id=>products.find(p=>p.id===id)!);
}
function offerPrintChoice(text:string, category:string|null, selected?:boolean){
  if (category==="printing")return true;
  if (selected)return false;
  if (!category)return productHints(text).length>0;
  // A generic mention of "kutu" cannot redirect a phone order.
  return namedProducts(text).some(p=>fold(p.name).includes(" "));
}
export function searchProducts(text:string) {
  const words=fold(text).split(" ");
  return terms.filter(({tokens})=>words.every(w=>tokens.some(t=>t.includes(w)))).map(row=>row.p);
}

export const turn=(kind:Kind,label:string,question:string,choices:string[]=[],key:string=kind):Turn=>({kind,key,label,question,choices});
const location=turn("location","Teslim yeri","Nereye teslim edilsin?");
const amount=turn("amount","Miktar","Ne kadar gerekiyor? Miktarı birimiyle birlikte yazabilirsiniz.",["500 adet","1.000 adet","2.000 adet"]);
const time=turn("time","Teslim süresi","En geç kaç gün içinde elinizde olmalı?",["3 gün","7 gün","14 gün","30 gün"]);
const partner=turn("partner","Üretim","Firmanın bazı işlemler için iş ortağıyla çalışması sizin için uygun mu?",["Kendi bünyesinde üretsin","İş ortağı olabilir"]);
const budget=turn("budget","Bütçe","Toplam bütçeniz belli mi?",["Teklifleri görmek istiyorum"]);
export const needDescription=turn("general","İhtiyaç","Hangi ürünü veya hizmeti arıyorsunuz?",[],"g-needDescription");
function generalPlace(category: string | null, remote: boolean): Turn {
  if (category === "printing") return location;
  if (category === "real-estate") return {...turn("location","Konum","Hangi il ve ilçede arıyorsunuz?"), requireDistrict:true};
  if (remote) return turn("location","Konum","Belirli bir şehirde mi arıyorsunuz, uzaktan da olur mu?",["Uzaktan"]);
  if (category === "services") return turn("location","Hizmet yeri","Hizmeti nerede almak istiyorsunuz?");
  return turn("location","Konum","Hangi il veya ilçede arıyorsunuz?");
}
export function productTurn(text:string) {
  const hints=productHints(text).map(p=>p.name);
  return turn("product","Ürün",hints.length===1?"Ürün olarak bunu mu seçelim?":"Tam olarak hangi işi yaptırmak istiyorsunuz?",hints);
}
export function readAmount(value:string): {quantity:number;unit:JobUnit} | null {
  const m=/^((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,3})?)\s*(adet|tane|tabaka|metre|kg|bobin|takım|iş|m²|m2|rulo|paket)?$/iu.exec(value.trim().toLocaleLowerCase("tr"));
  if(!m) return null;
  const unit=(m[2]==="tane"||!m[2]?"adet":m[2]==="m2"?"m²":m[2]) as JobUnit;
  const quantity=Number(m[1].replaceAll(".","").replace(",","."));
  return quantity>0 && quantity<=1e9 && jobUnits.includes(unit) && (Number.isInteger(quantity)||["kg","metre","m²"].includes(unit)) ? {quantity,unit}:null;
}
// A package's load and a sheet's dimensions are not order amounts.
// Keep explicit units, and leave ambiguous or conflicting amounts unanswered.
function statedAmount(text: string, canonical: string) {
  const raw = text.toLocaleLowerCase("tr");
  const counts = [...raw.matchAll(/(?:^|[\s:;(])(\d[\d.]*(?:,\d{1,3})?\s*(adet|tane|tabaka|metre|kg|bobin|takım|iş|m²|m2|rulo|paket))(?=\s|[.,;!)]|$)/gu)];
  if (!counts.length) return canonical;
  const possible = counts.filter(m => {
    const before = raw.slice(0, m.index);
    const after = fold(raw.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 35));
    if (/\d\s*(?:cm|mm|m)?\s*[×x*]\s*$/u.test(before)) return false;
    if (/\b(?:her biri|her isim\w*|kisi basi|bobin basi\w*)$/.test(fold(before))) return false;
    if (m[2] === "kg" && (/^(?:tasi|agir|yuk|kapasite|kaldir)/.test(after) || /(?:agirlik|kapasite|yuk)$/.test(fold(before)))) return false;
    return m[2] !== "metre" || !/^(?:eninde|genis|uzun|boy|yuksek)/.test(after);
  });
  if (possible.length === 1) return possible[0][1];
  const countsOnly = possible.filter(m=>!["metre","kg","m²","m2"].includes(m[2]));
  return countsOnly.length === 1 ? countsOnly[0][1] : "";
}

function readDays(value:string) {
  if (/[-−–+]/.test(value)) return 0;
  const s=fold(value);
  if(s==="yarin") return 1;
  const m=/^(?:en gec )?(\d+)\s*(gun|hafta)?(de|da|luk|lik)?( icinde| sonra| olsun)?$/.exec(s);
  const n=m?Number(m[1])*(m[2]==="hafta"?7:1):0;
  return n>0 && n<=365?n:0;
}
// Let the existing place resolver identify districts. A conflicting province
// warrants a follow-up instead of silently replacing the user's province.
function conflictingProvince(text: string, city: string) {
  return TURKEY_PROVINCES.some(p => p.il !== city && textMentionsPlace(text, p.il));
}

export function readPlace(s:string){
  const pair=s.trim().split(/\s*\/\s*/);
  const row=TURKEY_PROVINCES.find(r=>fold(r.il)===fold(pair[0]));
  if(!row && pair.length===1){
    const parsed=findProvinceAndDistrictInText(s);
    if(parsed?.il && !conflictingProvince(s,parsed.il))return {city:parsed.il,district:parsed.ilce || ""};
  }
  if(!row || pair.length>2)return null;
  const district=pair[1]?row.ilceler.find(v=>fold(v)===fold(pair[1])):"";
  return district===undefined?null:{city:row.il,district};
}
export function placeLabel(city:string,district:string){return district?city+" / "+district:city;}
export function normalizedReply(t:Turn,input:string):string | null{
  const v=input.trim();
  if(!v||v.length>1000)return null;
  if(/^(simdilik gec|atla|gec|skip|skip optional)$/.test(fold(v)))return t.optional?"Şimdilik geç":null;
  if(t.kind==="product")return catalog.has(v)||v==="Başka bir ihtiyaç"?v:null;
  if(t.kind==="amount"){
    const a=readAmount(v);return a?a.quantity.toLocaleString("tr-TR")+" "+a.unit:null;
  }
  if(t.kind==="location"){
    if(t.choices.includes("Uzaktan") && isRemoteLocationAnswer(v))return "Uzaktan";
    const a=readPlace(v);return a && (!t.requireDistrict||a.district)?placeLabel(a.city,a.district):null;
  }
  if(t.kind==="time")return readDays(v)?readDays(v)+" gün":null;
  if(t.kind==="partner"){
    if(/^(hayir|olmaz|uygun degil|istemiyorum|kendisi uretsin|kendisi yapsin|kendi uretsin|sadece kendi uretimi)$/.test(fold(v)))return t.choices[0];
    if(/^(evet|uygun|olur|olabilir|fark etmez|sorun degil|tamam)$/.test(fold(v)))return t.choices[1];
    return t.choices.includes(v)?v:null;
  }
  if(t.kind==="budget"&&fold(v)==="teklif bekliyorum")return budget.choices[0];
  if(t.kind==="budget")return isBudgetSatisfiedForPublish(v) ? formatBudgetAnswer(v) : null;
  if(t.kind==="general"){
    if(t.key==="g-quantity")return isPurchaseQuantityComplete(v) ? normalizePurchaseQuantity(v) : null;
    const picked=t.options?.find(o=>o.label.toLocaleLowerCase("tr-TR")===v.toLocaleLowerCase("tr-TR"));
    if(picked)return picked.label;
  }
  return v;
}
export const replyOf=(s:Conversation,key:string)=>s.replies.find(r=>r.prompt.key===key)?.answer;
export const chosen=(s:Conversation)=>catalog.get(replyOf(s,"product")||"");
export function begin(text:string, explicit?:PrintProduct, seededState?:CanonicalRequestState):Conversation {
  const s=initialState(text,explicit,seededState);
  return explicit || offerPrintChoice(text,s.category,s.categorySelected) ? s : refreshQuestions(s);
}
function initialState(text:string, explicit?:PrintProduct, seededState?:CanonicalRequestState):Conversation {
  const state=seededState??syncFromText(null,text).state;
  const result=resolveHybridQuestions(state);
  const category=state.categoryId;
  const blocked=result.suppressed.some(v=>v.startsWith("unsupported-"));
  const placePrompt=explicit ? location : generalPlace(category, remoteLocationAllowed(state));
  const budgetPrompt=category==="real-estate" && !explicit
    ? turn("budget","Bütçe","Düşündüğünüz bir fiyat aralığı var mı?",budget.choices) : budget;
  const s:Conversation={text,category,categoryName:getCategoryById(category||"")?.label??"",general:[],blocked,
    source:state, categorySelected:Boolean(seededState),replies:[],placePrompt,budgetPrompt};
  if(blocked)return s;
  const seed=(prompt:Turn,v:string)=>{
    const answer=normalizedReply(prompt,v); if(answer)s.replies.push({prompt,answer,seeded:true});
  };
  if(explicit)seed(productTurn(text),explicit.name);
  const field=(key:string)=>state.fields[key]?.provenance!=="INFERRED"?String(state.fields[key]?.value??""):"";
  const printing=Boolean(explicit) || offerPrintChoice(text,category,s.categorySelected);
  const count = printing ? statedAmount(text,field("quantity")) : field("quantity");
  if(count) {
    if(printing)seed(amount,count);
    else seed({...turn("general","Miktar","Kaç adet ya da ne kadar satın alacaksınız?",["Şimdilik geç"],"g-quantity"),optional:true},count);
  }
  const place = field("city") ? readPlace(field("city")) : null;
  const fromText=findProvinceAndDistrictInText(text);
  const parsed = place?.district ? place : fromText || place;
  if (parsed) {
    const city = "city" in parsed ? parsed.city : parsed.il;
    const district = "district" in parsed ? parsed.district : parsed.ilce;
    if(!conflictingProvince(text,city)){
      if(placePrompt.requireDistrict&&!district)placePrompt.initialCity=city;
      seed(placePrompt,placeLabel(city,district));
    }
  } else if(placePrompt.choices.includes("Uzaktan") && [field("city"),field("locationMode")].some(isRemoteLocationAnswer)){
    seed(placePrompt,"Uzaktan");
  }
  const period=fold(text).match(/\b(\d+)\s*(gun|hafta)(?:de|da|luk|lik)?\b/);
  if(!/[-−–]\s*\d+\s*(?:gün|gun|hafta)/iu.test(text)) {
    if(printing&&period)seed(time,period[1]+" "+period[2]);else if(field("delivery"))seed(time,field("delivery"));
  }
  if(field("budget"))seed(budgetPrompt,field("budget"));
  return s;
}
function contextualInput(s: Conversation, selected: PrintProduct) {
  const text=clarifiedInput(s);
  const suggestions = namedProducts(text);
  // Preserve shared dimensions for an ambiguous box choice, but don't carry
  // a named former product's finish or process into a replacement product.
  return suggestions.length && !suggestions.some(p => p.id === selected.id) ? "" : text;
}

function explicitLot(text: string, answers: Record<string, string>, total: number) {
  if (fold(answers.detail ?? "") === "tek isim") return total;
  const variants = fold(answers.variants ?? "");
  const count = /\b(\d+) (?:farkli )?isim\b/.exec(fold(text + " " + (answers.detail ?? "")));
  if (variants === "esit dagilsin" && count && total % Number(count[1]) === 0)
    return total / Number(count[1]);
  // Only a complete, additive breakdown may be compared with the firm's minimum.
  const parts = (answers.variants ?? "").split(/\s*(?:\+|\/|\bve\b)\s*/i);
  if (parts.length < 2 || (count && Number(count[1]) !== parts.length)) return;
  const quantities = parts.map(part => readAmount(part)).map(a => a?.unit === "adet" ? a.quantity : 0);
  if (quantities.every(n => n > 0) && quantities.reduce((sum,n) => sum+n,0) === total)
    return Math.min(...quantities);
}

function included(r:Reply){
  return optionValue(r.prompt,r.answer)!=="skip_optional";
}
function technical(s:Conversation){
  return Object.fromEntries(s.replies.filter(r=>r.prompt.kind==="detail" && included(r)).map(r=>[r.prompt.key,r.answer]));
}
// Both views use the same scheduler, product rules and reply history. The full
// conversation retains its original question order for existing consumers.
function pendingTurns(s:Conversation, review=false):Turn[]{
  if(s.blocked)return [];
  const missing=(p:Turn)=>{
    const answer=replyOf(s,p.key);
    if(!answer)return true;
    if(!review || p.optional)return false;
    // If clarification did not resolve the subject, the planner still asks it.
    if(p.kind==="general")return true;
    return !normalizedReply(p,answer);
  };
  const product=chosen(s);
  const text=clarifiedInput(s);
  if (!replyOf(s,"product") && offerPrintChoice(text,s.category,s.categorySelected))return [productTurn(text)];
  if(!product){
    // A missing catalogue match is not a missing subject. A declined print
    // suggestion still needs the buyer to name their alternative.
    if(!s.category || s.category==="printing"){
      const place=s.source?.fields.city?.value;
      const named=!replyOf(s,"product") && namesNeed(s.text,place);
      if(!named && !s.replies.some(r=>isSubject(r.prompt) && namesNeed(r.answer,place)))return [needDescription];
    }
    return [...s.general,s.placePrompt,s.budgetPrompt].filter(missing);
  }
  if(missing(amount))return [product.id==="cepli-dosya"
    ? {...amount,question:"Kaç adet cepli dosya bastırmak istiyorsunuz?"} : amount];
  const basics=[location,time,partner,budget].filter(missing);
  if(review && basics.length)return basics;
  const details=printingDetails(product.id,contextualInput(s,product),technical(s))
    .filter(q=>!replyOf(s,q.key))
    .map((q):Turn=>review ? {...q,kind:"detail",optional:true,choices:[...q.choices,"Şimdilik geç"]} : {...q,kind:"detail"});
  return [...details,...basics];
}
export function nextTurn(s:Conversation):Turn | null{
  return pendingTurns(s)[0]??null;
}
/** No optional reply or skip is fabricated when a user accepts the short preview. */
export function chatReview(s:Conversation):{required:Turn|null;optional:Turn[];draft:ChatDraft|null}{
  const pending=pendingTurns(s,true);
  // For a bare starter, let the buyer name the preference before asking
  // for location. It remains skippable. A cleared detail must stay cleared.
  const first = !s.replies.length ? pending.find(t => t.opening) : undefined;
  // Walk through skippable product questions before location. If a buyer
  // already passed that step (including an older draft), keep new preferences
  // in Details. A city or price extracted from the first message isn't a step.
  const pastGuidance = s.replies.some(r => !r.seeded && (r.prompt.kind === "location" || r.prompt.kind === "budget"));
  const required = first ?? pending.find(t => !t.optional || (t.guided && !pastGuidance)) ?? null;
  const draft=s.blocked||required ? null : buildDraft(s);
  return {required,optional:draft?pending:[],draft};
}
// Connect sends plain text with labeled lines. Once those exact fields have
// their own answers, feeding the labels back to the title builder would name
// the product “iPhone 15 Pro Konum Toplam bütçe”. Keep any other notes intact.
export function requestFormDraft(draft:ChatDraft):ChatDraft {
  if(!draft.text.includes("\n"))return draft;
  const place=[draft.city,draft.district].filter(Boolean).join(" ");
  const text=draft.text.split(/\r?\n/).filter((line,i)=>{
    if(i===0)return true;
    const match=/^\s*(Konum|Toplam bütçe|Bütçe)\s*:\s*(.+?)\s*$/iu.exec(line);
    if(!match)return true;
    if(fold(match[1])==="konum")return !place || fold(match[2])!==fold(place);
    return !draft.budget || match[2]!==draft.budget;
  }).join("\n").trim();
  return text.length>=3 && text!==draft.text ? {...draft,text} : draft;
}
function originalAnswer(s:Conversation,prompt:Turn){
  const previous=s.replies.find(r=>r.prompt.key===prompt.key);
  return previous?.seeded ? previous.answer : previous?.original??prompt.initialCity;
}
export function chatEditWarning(s:Conversation,prompt:Turn,answer:string):string|null{
  const source=originalAnswer(s,prompt);
  if(!source || reviseChatText(clarifiedInput(s),prompt,source,answer)!==null)return null;
  return "Bu bilgiyi ilk mesajınızda da belirttiniz. Çelişki olmaması için ilk mesajınızı düzenleyin.";
}
export function saveReply(s:Conversation,prompt:Turn,answer:string):Conversation{
  const changed=replyOf(s,prompt.key)!==answer;
  const original=originalAnswer(s,prompt);
  if(changed && original && chatEditWarning(s,prompt,answer))return s;
  let replies=s.replies.slice();
  if(prompt.kind==="product"&&changed){
    replies=replies.filter(r=>isSubject(r.prompt)||!["detail","general","partner"].includes(r.prompt.kind));
    if (catalog.has(answer)) replies=replies.filter(r=>r.prompt.kind!=="location"||!isRemoteLocationAnswer(r.answer))
      .map(r=>r.prompt.kind==="location"?{...r,prompt:location}:r);
  }
  const index=replies.findIndex(r=>r.prompt.key===prompt.key);
  const reply=original?{prompt,answer,original}:{prompt,answer};
  if(index===-1)replies.push(reply);else replies[index]=reply;
  const updated={...s,replies};
  const product=chosen(updated);
  if(changed && isSubject(prompt)){
    // Reparse the whole clarified request. Replace only facts taken from the old
    // wording, retaining later manual corrections that still apply.
    const fresh=initialState(clarifiedInput(updated));
    const sameCategory=fresh.category===s.category;
    const keep=replies.filter(r=>!r.seeded && (isSubject(r.prompt) || r.prompt.kind==="budget" ||
      (r.prompt.kind==="product" && r.answer==="Başka bir ihtiyaç" && sameCategory) ||
      (r.prompt.kind==="location" ? normalizedReply(fresh.placePrompt,r.answer) :
        sameCategory && r.prompt.kind==="general")))
      .map(r=>({...r,prompt:r.prompt.kind==="location"?fresh.placePrompt:r.prompt,
        original:replyOf(fresh,r.prompt.key)??(r.prompt.kind==="location"?fresh.placePrompt.initialCity:undefined)}));
    const known=fresh.replies.filter(r=>!keep.some(k=>k.prompt.key===r.prompt.key));
    return refreshQuestions({...fresh,text:s.text,categorySelected:sameCategory&&s.categorySelected,replies:[...known,...keep]},prompt);
  }
  if(!product && changed) {
    if(prompt.kind==="location")updated.replies=updated.replies.filter(r=>r.prompt.key!=="g-neighborhoods");
    return refreshQuestions(updated,index>=0?prompt:undefined);
  }
  if(product&&prompt.kind==="detail"&&index>=0&&changed){
    const keep=new Set(printingDetails(product.id,contextualInput(updated,product),technical(updated)).map(p=>p.key));
    updated.replies=updated.replies.filter(r=>r.prompt.kind!=="detail"||keep.has(r.prompt.key));
  }
  return updated;
}
export function toDraft(s:Conversation):ChatDraft|null {
  if(s.blocked||nextTurn(s))return null;
  return buildDraft(s);
}
function buildDraft(s:Conversation):ChatDraft|null {
  const p=chosen(s);
  const place=readPlace(replyOf(s,"location")||"");
  const budgetText=replyOf(s,"budget");
  let text=clarifiedInput(s);
  for(const r of s.replies){
    if(!r.original)continue;
    const revised=reviseChatText(text,r.prompt,r.original,r.answer);
    if(revised===null)return null;
    text=revised;
  }
  const draft:ChatDraft={text,details:s.replies.filter(r=>included(r) && !isSubject(r.prompt) && !["budget","location","partner","amount","time"].includes(r.prompt.kind))
    .map(r=>r.prompt.label+" · "+r.answer).join("\n"),city:place?.city,district:place?.district||undefined,budget:budgetText};
  if(!p){
    if(s.placePrompt.choices.includes("Uzaktan") && replyOf(s,"location")==="Uzaktan")draft.city="Uzaktan";
    draft.categoryId=s.category??undefined;
    draft.categorySelected=s.categorySelected;
    draft.subcategorySlug=s.source?.subcategorySlug??undefined;
    draft.answers=generalAnswers(s);
    const preferences=s.replies.filter(r=>r.prompt.key.startsWith("dress:") && included(r))
      .map(r=>({question:r.prompt.label,answer:r.answer,skipped:false}));
    if(preferences.length)draft.assistantReplies=preferences;
    const common=(key:string)=>{
      const row=s.replies.find(r=>canonicalKey(r.prompt)===key);
      return row && optionValue(row.prompt,row.answer)!=="skip_optional" ? row.answer : undefined;
    };
    draft.quantity=common("quantity");
    draft.delivery=common("delivery");
    draft.details=s.replies.filter(r=>r.prompt.kind!=="product" && included(r))
      .map(r=>r.prompt.label+" · "+r.answer).join("\n");
    return draft;
  }
  const qty=readAmount(replyOf(s,"amount")||"");
  const context=contextualInput(s,p);
  const details=technical(s);
  const smallestLot=p.id==="kartvizit" && qty?.unit==="adet" ? explicitLot(context,details,qty.quantity) : undefined;
  const job=parsePrintJob({productId:p.id,...qty,...(smallestLot ? {smallestLot} : {}),city:place?.city,days:readDays(replyOf(s,"time")||""),
    allowPartner:replyOf(s,"partner")===partner.choices[1],operations:requestedOperations(p.id,context,details)});
  if(!job)return null;
  draft.job=job;
  return draft;
}
