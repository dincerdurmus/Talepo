/** Adapt Talepo's existing planner and canonical option values for a one-question conversation. */
import { statedBudgetText } from "@/lib/request-composer/application-fields";
import { starters } from "@/lib/request-composer/chat-starters";
import { toResolverFieldBag } from "@/lib/request-composer/build-state";
import { resolveCategoryQuestionContract } from "@/lib/request-category-engine";
import { resolveHybridQuestions } from "@/lib/request-composer/questions";
import { syncFromBrowse } from "@/lib/request-composer/sync";
import { isAnySentinel, type CanonicalRequestState } from "@/lib/request-composer/types";
import { humanLabel, planAnswerApplication } from "@/lib/request-composer/v2/answer-apply-plan";
import { composerFieldDisplayValue } from "@/lib/request-composer/v2/display-format";
import { scheduledToFocusedQuestion } from "@/lib/request-composer/v2/focused-questions";
import { scheduleNextQuestions, softStatusFromAnswerValue } from "@/lib/request-composer/v2/question-scheduler";
import { readRequestSubject } from "@/lib/request-composer/v2/request-subject";
import type { ChatAnswer, Conversation, Reply, Turn } from "./chat";
import { weddingDressQuestions } from "./wedding-dress";

function normalized(text: string) {
  return text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i").replace(/\s+/g, " ").trim();
}

const keys: Record<string, string> = {location:"city", budget:"budget", time:"delivery", amount:"quantity"};
export function canonicalKey(t: Turn) {
  return t.key.startsWith("g-") ? t.key.slice(2) : keys[t.kind];
}

export function optionValue(prompt: Turn, display: string): string {
  const value = prompt.options?.find(o => normalized(o.label) === normalized(display))?.value ?? display;
  if (prompt.optional && /^(?:simdilik gec|gec|atla|skip|skip_optional)$/.test(normalized(value))) return "skip_optional";
  if (isAnySentinel(value) || softStatusFromAnswerValue(value)==="no_preference") return "no_preference";
  if (softStatusFromAnswerValue(value)==="unknown") return "unknown";
  return value;
}

const subjectKeys = new Set(["needDescription", "productIdentity"]);
export const isSubject=(t: Turn)=>subjectKeys.has(canonicalKey(t));

// A location or an amount can already be filled in without naming the item.
// Check each message separately so two vague replies don't become a subject.
export function namesNeed(message: string, location?: string | null) {
  const text = message.trim().replace(/[.!?,…]+$/u, "").trim();
  if (softStatusFromAnswerValue(text)) return false;
  const words = (value: string) => normalized(value).replace(/[^a-z0-9]+/g, " ").trim();
  let subject = words(text.replace(statedBudgetText(text), " "));
  for (const part of location?.split("/") ?? []) {
    const name = words(part);
    if (name) subject = subject.replace(new RegExp("\\b" + name + "(?: ?n?[dt][ae]n?)?\\b", "g"), " ");
  }
  subject = subject.replace(/\b(?:konum|butcem?|adet|tane|evet|hayir|tamam|bilmiyorum|baska|fark etmiyor)\b/g, " ").trim();
  return !/^(.)\1+$/.test(subject) && readRequestSubject({text:subject}).named;
}

// A model such as “Galaxy S24” is not itself a brand. Let the regular
// text interpreter split a concrete answer into brand, model and specs.
function phoneIdentity(prompt: Turn, value: string) {
  return prompt.opening && prompt.key === "g-brand" && !["skip_optional", "no_preference", "unknown"].includes(value);
}
const handoffKeys = new Set(["quantity", "city", "district", "budget", "delivery", "locationMode"]);
export function generalAnswers(s: Conversation):ChatAnswer[] {
  const answers=new Map<string,ChatAnswer>();
  for (const [key, field] of Object.entries(s.source?.fields ?? {})) {
    if (field.provenance!=="EXPLICIT_BROWSE" || handoffKeys.has(key)) continue;
    const value=field.kind==="ANY"?"no_preference":field.canonicalValue||field.value;
    if (!value || field.kind==="UNKNOWN" || field.kind==="NOT_APPLICABLE") continue;
    const display=field.kind==="ANY"?"Fark etmez":composerFieldDisplayValue({key,value:field.value||value,categoryId:s.category});
    const label=humanLabel(key,{categoryId:s.category})||"Seçim";
    answers.set(key,{key,value,display,label});
  }
  for(const {prompt,answer} of s.replies) {
    if (prompt.kind!=="general") continue;
    const key=canonicalKey(prompt);
    const value=optionValue(prompt,answer);
    if(!key || subjectKeys.has(key) || phoneIdentity(prompt,value) || (handoffKeys.has(key)&&value!=="skip_optional"))continue;
    answers.set(key,{key,display:answer,value,label:prompt.label});
  }
  return [...answers.values()];
}

export function clarifiedInput(s: Conversation){
  const phone = s.replies.find(r => r.prompt.opening && phoneIdentity(r.prompt, optionValue(r.prompt, r.answer)));
  if (phone) {
    const name = phone.answer.trim();
    return name + (/\btelefon(?:u)?\b/.test(normalized(name)) ? " arıyorum." : " telefon arıyorum.");
  }
  const answers=s.replies.filter(r=>isSubject(r.prompt)).map(r=>r.answer);
  return answers.length ? [s.text.trim(),...answers].join(" ").trim() : s.text;
}

function withAnswers(seed: CanonicalRequestState, replies: Reply[]) {
  let state=seed;
  const skipped:string[]=[];
  const answered:string[]=[];
  for(const {prompt,answer} of replies) {
    const key=canonicalKey(prompt);
    if (!key || subjectKeys.has(key)) continue;
    const value=optionValue(prompt,answer);
    if(value==="skip_optional") {skipped.push(key);continue}
    answered.push(key);
    if (phoneIdentity(prompt,value)) continue;
    for (const effect of planAnswerApplication({fieldKey:key,rawValue:value}).effects) {
      if(effect.kind!=="canonical")continue;
      state=syncFromBrowse(state,{
        key:effect.fieldKey, value:effect.value, isAny:effect.isAny, kind:effect.valueKind,
      }).state;
    }
  }
  return {state,skipped,answered};
}

// Omit a redundant prompt only. Never infer a missing attribute or create a seller constraint from text.
function redundant(key:string, text:string, values:Record<string,string>) {
  if (key==="jobSize") return true; // This generic question asks about rooms even on a software project.
  if (key==="fridgeCapacity") return /\b\d+\s*(?:litre|lt|l)\b/.test(text);
  if (key==="diaperSize") return /\d+\s*(?:numara|no\b|beden)/.test(text);
  if (key==="tireQuantity") return Boolean(values.quantity);
  if (key==="delivery") return /\b(?:bugun|yarin|haftaya|\d+\s*(?:gun|hafta)\s*icinde)\b/.test(text);
  if (key==="material") return Boolean(values.cookwareSetType && /^(?:dokum|seramik|celik|cam|granit)$/.test(normalized(values.cookwareSetType)));
  if (/^(?:diningSeats|pieceCount|dinnerwareSize|dinnerwareCount)$/.test(key)) return /\b\d+\s*kisilik/.test(text);
  if (/^(?:homeCleaningSize|paintArea)$/.test(key)) return Boolean(values.area || values.roomCount) || /\d+\s*(?:m2|m²|metrekare)/.test(text);
  if (/^diaperCare/.test(key) && normalized(values.productType||"")==="bebek bezi") return true;
  if (key==="condition" && /^(?:bebek bezi|islak mendil|bebek mamasi)$/.test(normalized(values.productType||""))) return true;
  return false;
}

export function generalQuestions(s:Conversation):Turn[] {
  if(!s.source || s.blocked || s.category==="printing")return [];
  if(!s.category || (s.category==="services" && !s.categorySelected)){
    const dress=weddingDressQuestions(clarifiedInput(s),s.replies,s.category==="services");
    if(dress)return dress;
  }
  if(!s.category)return [];
  const {state,skipped,answered}=withAnswers(s.source,s.replies);
  const values=toResolverFieldBag(state);
  const categoryId=s.category;
  const productType=values.productType||values.serviceType||values.applianceType||values.solutionType||
    values.furnitureType||values.kitchenProductType||values.babyProductType||values.machineType;
  const hybrid=resolveHybridQuestions(state);
  const text=clarifiedInput(s);
  const schedule=scheduleNextQuestions({
    previewRecommended:true, categoryId, values, fieldStates:state.fields,
    answeredKeys:answered, optionalSkippedKeys:skipped, needType:values.needType,
    rawText:text, hybridCandidates:hybrid.candidates,
    realEstateLocationComplete:categoryId==="real-estate" && Boolean(values.city?.includes("/")),
    isRemoteService:values.city==="Uzaktan",
  });
  const required=schedule.visible.filter(q=>schedule.blockingFieldKeys.includes(q.fieldKey));
  const seen=new Set([...skipped,...answered,"city","budget","locationMode","title"]);
  const questions: Turn[]=[];
  const starter = !s.categorySelected && starters.find(x => x.id === categoryId);
  const preference = starter && [starter.label, starter.text].some(example => normalized(example) === normalized(s.text))
    ? starter.preference : undefined;
  for (const q of [...required,...schedule.recommended]) {
    const key=q.fieldKey;
    if(seen.has(key))continue;
    seen.add(key);
    const optional=!schedule.blockingFieldKeys.includes(key);
    if(optional && redundant(key,normalized(text),values)) continue;
    if(optional && categoryId==="technology" && ["service","software"].includes(values.needType) &&
        ["brand","condition"].includes(key)) continue;
    const opening = optional && preference === "g-" + key;
    if (opening && key === "brand") {
      questions.push({
        kind: "general", key: "g-brand", label: "Marka veya model", optional, opening: true,
        question: "Belirli bir marka veya model arıyor musunuz?",
        choices: ["Fark etmez", "Şimdilik geç"],
      });
      continue;
    }
    const focused=scheduledToFocusedQuestion(q,hybrid.candidates.find(c=>c.fieldKey===key),{
      productType, brand:values.brand, needType:values.needType, listingType:values.listingType,
    });
    const control=focused.control;
    const choices=(control?.options ?? []).filter(o=>!o.opensCustom && !o.value.startsWith("__") && !o.soft);
    const options=choices.filter(o=>!(key==="condition" && o.label==="Yenilenmiş" && categoryId!=="technology"))
      .map(o=>key==="quantity" ? {...o,label:o.value} : o);
    const shown=options.slice(0,5).map(o=>o.label);
    const soft=control?.softOptions ?? [];
    if (optional) {
      const any=soft.find(o=>o.value==="no_preference"||o.value==="flexible") ??
        (opening ? {label:"Fark etmez",value:"no_preference"} : undefined);
      if(any) {options.push(any);shown.push(any.label)}
      options.push({label:"Şimdilik geç",value:"skip_optional"});
      shown.push("Şimdilik geç");
    }
    questions.push({
      ...(opening && {opening}),
      kind:"general",key:"g-"+key, label:key==="quantity"?"Miktar":q.summaryLabel, optional,
      question:key==="condition" && categoryId!=="automotive" && q.prompt==="Ürün durumu tercihiniz var mı?"
        ? "Sıfır mı, ikinci el mi düşünüyorsunuz?" : q.prompt,
      choices:[...new Set(shown)],options,
    });
  }
  // The short conversational list normally stops at the neighborhood.
  // The voluntary details sheet also offers the apartment contract's own
  // floor/age questions. Keep them here so edits replay the same contract.
  if (categoryId === "real-estate" && values.propertyType) {
    const contract = resolveCategoryQuestionContract({ categoryId, productType: values.propertyType });
    const apartment = contract?.questions.some(q => q.fieldKey === "floor") &&
      contract.questions.some(q => q.fieldKey === "buildingAge");
    if (contract && apartment) {
      const message = normalized(text);
      for (const q of contract.questions) {
        const key = q.fieldKey;
        if ((key !== "floor" && key !== "buildingAge") || q.importance !== "optional" ||
            seen.has(key) || values[key]) continue;
        if (key === "floor" && /\b(?:ara|giris|en ust|zemin|[0-9]+\.?)\s*kat(?:ta|i)?\b/.test(message)) continue;
        if (key === "buildingAge" && (values.newBuildPreference || /\b\d+\s*(?:yas|yillik)/.test(message))) continue;
        const choices = key === "floor" ? ["Ara kat", "Giriş katı", "En üst kat"] :
          ["Sıfır", "5 yaşına kadar", "10 yaşına kadar"];
        questions.push({
          key: "g-" + key, kind: "general", optional: true, label: q.summaryLabel,
          question: q.prompt, choices: [...choices, "Fark etmez", "Şimdilik geç"],
        });
      }
    }
  }
  // A change of condition can make the mileage or model year question obsolete.
  // Present the controlling preference before the questions that depend on it.
  const priority=(t:Turn)=>!t.optional ? 0 : ["g-needType","g-listingType","g-propertyType"].includes(t.key) ? 1 :
    t.key==="g-condition" ? 2 : t.key==="g-brand" ? 4 : ["g-delivery","g-quantity"].includes(t.key) ? 5 : 3;
  return questions.sort((a,b)=>priority(a)-priority(b));
}

/** Re-evaluate dependent answers in their original order, retaining unrelated responses. */
export function refreshQuestions(s:Conversation, edited?:Turn):Conversation {
  if(!s.source || s.blocked)return s;
  let current=s;
  if(edited){
    const replies: Reply[]=[];
    for(const r of current.replies) {
      if(r.prompt.kind==="general" && !subjectKeys.has(canonicalKey(r.prompt)) &&
        !(r.prompt.key==="g-quantity" && current.source?.fields.quantity?.provenance==="EXPLICIT_TEXT")) {
        const available=generalQuestions({...current,replies}).find(q=>q.key===r.prompt.key);
        if(!available)continue;
        replies.push({...r,prompt:available});
      } else replies.push(r);
    }
    current={...current,replies};
  }
  return {...current,general:generalQuestions(current)};
}
