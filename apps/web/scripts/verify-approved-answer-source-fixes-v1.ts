import assert from "node:assert/strict";
import { syncFromText } from "@/lib/request-composer";
import { classifyAnswerAuthority, mayCloseQuestion } from "@/lib/request-composer/answer-authority";
import { deriveExplicitNeedType } from "@/lib/request-composer/build-state";
import { explicitFieldEvidence } from "@/lib/request-understanding/explicit-field-evidence";
import { findProvinceAndDistrictInText } from "@/lib/geo/turkey-districts";
import { scheduleNextQuestions } from "@/lib/request-composer/v2/question-scheduler";
import { resolveHybridQuestions } from "@/lib/request-composer/questions";

const state = (text: string) => syncFromText(null, text).state;
let checks = 0;
function check(name: string, fn: () => void) { fn(); checks++; console.log(`PASS ${name}`); }
const normalizations = [
  ["Araba lastiği arıyorum 205/55 R16", "needType", "tire"],
  ["Araba lastiği arıyorum 205/55 R16", "tireItemType", "Lastik"],
  ["Jeneratör arıyorum 100 kVA", "needType", "machine"],
  ["Ankara Çankaya'da satılık 3+1 daire arıyorum", "city", "Ankara / Çankaya"],
  ["Düğün fotoğrafçısı arıyorum", "serviceType", "fotoğrafçı"],
  ["Uzaktan İngilizce dersi arıyorum", "serviceType", "ders"],
  ["Kombi bakımı yaptırmak istiyorum", "serviceType", "bakım"],
];
for (const [text,key,value] of normalizations) check(`normalization: ${key} / ${text}`, () => {
  const s=state(text); assert.equal(s.fields[key]?.value, value);
  const proof=explicitFieldEvidence(text,key,value);
  assert(proof?.kind === "explicit" || (key === "needType" && deriveExplicitNeedType(s.understanding,s.categoryId)?.value === value));
  assert(mayCloseQuestion(classifyAnswerAuthority(s.fields[key])));
  assert(!resolveHybridQuestions(s).next.some(q=>q.key===key), "already supplied field repeated");
});
for (const [district,province,text] of [
  ["Kadıköy","İstanbul","Kadıköy'de kiralık 2+1 daire arıyorum, bütçem aylık 25 bin TL"],
  ["Bodrum","Muğla","Deniz manzaralı yazlık arıyorum Bodrum'da"],
]) check(`separate geographic origins: ${district}`, () => {
  const s=state(text); const loc=s.understanding.location;
  assert.equal(loc?.city?.value,province); assert.equal(loc?.city?.source,"GEO_CATALOG");
  assert.equal(loc?.district?.source,"USER_EXPLICIT");
  assert.equal(s.fields.city?.value,`${province} / ${district}`);
  assert.equal(s.fields.city?.provenance,"CATALOG_ENRICHED");
  assert.equal(s.fields.city?.components?.province.source,"GEO_CATALOG");
  assert.equal(s.fields.city?.components?.district.source,"USER_EXPLICIT");
  assert(mayCloseQuestion(classifyAnswerAuthority(s.fields.city)));
  const values=Object.fromEntries(Object.entries(s.fields).map(([k,v])=>[k,String(v.value??"")]));
  const scheduled=scheduleNextQuestions({categoryId:s.categoryId!,values,fieldStates:s.fields,hybridCandidates:[],realEstateLocationComplete:true});
  assert(!scheduled.visible.some(q=>q.fieldKey === "city"));
});
for (const text of ["Ev arıyorum","3+1 ev arıyorum kiracılı olmasın"]) check(`housing is not narrowed: ${text}`, () => {
  const s=state(text); assert.equal(s.categoryId,"real-estate");
  assert.equal(s.fields.propertyType?.kind,"UNKNOWN"); assert.equal(s.taxonomyNodeId,null);
  assert.equal(s.understanding.requestSubject.name?.value,"ev");
  if(text.includes("3+1")) { assert.equal(s.fields.roomCount?.value,"3+1"); assert.equal(s.understanding.preferences.tenantOccupied?.value,false); }
});
for(const [text,category,kind,object] of [
  ["Özel ölçü dolap yaptırmak istiyorum","furniture","MANUFACTURED_ITEM","dolap"],
  ["şirket logosu yaptırmak istiyorum","services","SERVICE","logosu"],
  // Kurucu kararı (2026-11-30, "hizmet"): web sitesi yaptırmak Hizmetler'dedir.
  ["Web sitesi yaptırmak istiyorum","services","SERVICE","web sitesi"],
]) check(`commissioned object: ${object}`,()=>{
  const s=state(text); assert.equal(s.categoryId,category);
  assert.equal(s.understanding.requestSubject.kind.value,kind);
  assert(s.understanding.requestSubject.name?.value.includes(object));
  assert(!Object.values(s.fields).some(f=>f.value === "servis"));
  assert(!s.understanding.requestSubject.displayPhrase?.value.includes("özel ölçü özel ölçü"));
});
check("negative controls: no authority from unrelated text or stored labels",()=>{
  assert.equal(explicitFieldEvidence("Lastik istemiyorum, jant arıyorum","tireItemType","Lastik"),null);
  assert.equal(explicitFieldEvidence("Kombi arıyorum","serviceType","bakım"),null);
  assert.equal(explicitFieldEvidence("Düğün fotoğrafçısı arıyorum","serviceType","servis"),null);
  assert.equal(explicitFieldEvidence("Ankara Çankaya'da daire arıyorum","city","İstanbul / Kadıköy"),null);
  assert.equal(findProvinceAndDistrictInText("Merkez'de ev arıyorum"),null);
});
check("explicit property subtype is retained",()=>{
  assert.match(String(state("3+1 daire arıyorum").fields.propertyType?.value),/daire/iu);
  assert.match(String(state("Villa arıyorum").fields.propertyType?.value),/villa/iu);
});
console.log(`${checks} checks passed; 14 approved warning records plus negative/regression controls. CPU only.`);


