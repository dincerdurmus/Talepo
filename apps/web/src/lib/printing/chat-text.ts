import { placeTakesHardSuffix, placeTakesPronominalN, textMentionsPlace } from "@/lib/geo/turkey-districts";
import { splitPurchaseQuantity, statedBudgetText } from "@/lib/request-composer/application-fields";
import { buildReadingHighlights } from "@/lib/request-composer/v2/reading-highlights";
import { parseBudgetStatus } from "@/lib/request-composer/v2/global-core-profile";
import type { Turn } from "./chat";

// Use the original utterance as the source of truth. Only update the span
// belonging to the edited fact; rebuilding the whole sentence drops free text.
function replacePlace(text:string, source:string, answer:string) {
  const [span]=buildReadingHighlights({text,facts:[{key:"city",label:"Konum",displayValue:source}]});
  if(!span)return null;
  const before=text.slice(0,span.start);
  const tail=text.slice(span.end);
  const suffix=/^(['’]?)(n?[dt][ae]n?|[ny]?[ae])?(?![\p{L}\p{N}’'])/iu.exec(tail);
  if(!suffix || /[\p{L}\p{N}]$/u.test(before))return null;
  const after=tail.slice(suffix[0].length);
  // Do not silently replace two places, e.g. a pickup and drop-off pair.
  if(source.split(" / ").some(part=>textMentionsPlace(before+" "+after,part)))return null;
  const place=answer.replace(" / "," ");
  const old=suffix[2]?.toLocaleLowerCase("tr-TR");
  if(!old || answer==="Uzaktan")return before+place+after;
  const name=place.toLocaleLowerCase("tr-TR");
  const vowel=/[aıou]/u.test(name.match(/[aeıioöuü]/gu)?.at(-1)??"")?"a":"e";
  const n=placeTakesPronominalN(name);
  const ending=/[dt]/.test(old)
    ? (n?"n":"")+(placeTakesHardSuffix(name)?"t":"d")+vowel+(old.endsWith("n")?"n":"")
    : (n?"n":/[aeıioöuü]$/u.test(name)?"y":"")+vowel;
  return before+place+(suffix[1]||"’")+ending+after;
}

function replaceBudget(text:string, source:string, answer:string) {
  const money=statedBudgetText(text);
  if(!money || text.indexOf(money)!==text.lastIndexOf(money))return null;
  const index=text.indexOf(money);
  const before=text.slice(0,index);
  const after=text.slice(index+money.length);
  if(/[\p{L}\d]$/u.test(before) || /^[\p{L}\d'’]/u.test(after))return null;
  if(parseBudgetStatus(source)!=="specified")return null;
  if(parseBudgetStatus(answer)==="open_to_offers"){
    const lead=before.replace(/(?:bütçe[m]?|butce[m]?)\s*[:=]?\s*$/iu,"");
    // Never turn a fragment such as “35.000 TL bütçeyle” into an invalid phrase.
    if(!/(?:^|[.!?])\s*$/u.test(lead) || !/^\s*(?:[.!?]|$)/u.test(after))return null;
    return lead+answer+after;
  }
  return before+answer+after;
}

function replaceQuantity(text:string, source:string, answer:string) {
  const {unit,amount}=splitPurchaseQuantity(source);
  if(!unit || !/^\d[\d.,]*$/u.test(amount))return null;
  const unitPattern=/^(?:adet|tane)$/iu.test(unit)?"(?:adet|tane)":unit;
  const matches=[...text.matchAll(new RegExp(String.raw`(?<![\p{L}\d.,])([\d.,]+)\s*${unitPattern}(?![\p{L}\d])`,"giu"))]
    .filter(m=>m[1].replaceAll(".","")===amount.replaceAll(".",""));
  if(matches.length!==1)return null;
  const hit=matches[0];
  const before=text.slice(0,hit.index);
  const after=text.slice(hit.index+hit[0].length);
  if(answer==="Şimdilik geç")return before+after.trimStart();
  return before+answer+after;
}

function replaceTime(text:string,source:string,answer:string) {
  const matches=[...text.matchAll(/(?<![\p{L}\d])(?:(\d+)\s*(gün|gun|hafta)(de|da)?|yarın)(?![\p{L}\d])/giu)]
    .filter(m=>(m[1]?Number(m[1])*(/^hafta$/iu.test(m[2])?7:1):1)===parseInt(source,10));
  if(matches.length!==1)return null;
  const hit=matches[0];
  const value=answer+(hit[3]?"de":!hit[1]?" içinde":"");
  return text.slice(0,hit.index)+value+text.slice(hit.index+hit[0].length);
}

/** Null means that the user's original sentence needs manual clarification. */
export function reviseChatText(text:string,prompt:Turn,source:string|undefined,answer:string):string|null {
  if(!source || source===answer)return text;
  if(prompt.kind==="location")return replacePlace(text,source,answer);
  if(prompt.kind==="budget")return replaceBudget(text,source,answer);
  if(prompt.kind==="amount" || prompt.key==="g-quantity")return replaceQuantity(text,source,answer);
  if(prompt.kind==="time")return replaceTime(text,source,answer);
  return text;
}
