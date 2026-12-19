// In-memory tests of the real scheduler, draft and handoff. Never publish.
import assert from "node:assert/strict";
import { starters } from "../src/lib/request-composer/chat-starters";
import { chatCategory } from "../src/lib/request-composer/chat-browser";
import {
  begin, chatEditWarning, chatReview, nextTurn, normalizedReply, productHints, productTurn, replyOf, requestFormDraft, saveReply, toDraft,
  type Conversation, type Turn,
} from "../src/lib/printing/chat";
import { planGeneralHandoff } from "../src/lib/printing/general-handoff";
import { buildPublishDescriptions } from "../src/lib/request/publish-descriptions";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";

const cases = {
  automotive: "Toyota Corolla arıyorum.",
  appliances: "Buzdolabı arıyorum.",
  technology: "iPhone 15 Pro 256 GB arıyorum.",
  furniture: "6 kişilik yemek masası arıyorum.",
  machinery: "CNC torna makinesi arıyorum.",
  "home-kitchen": "Döküm tencere arıyorum.",
  health: "Katlanabilir tekerlekli sandalye arıyorum.",
  baby: "Bebek arabası arıyorum.",
  services: "Evimi boyatmak için usta arıyorum.",
  "real-estate": "Ankara'da 3+1 kiralık daire arıyorum.",
};

function answer(s:Conversation,t:Turn|undefined|null,value:string) {
  assert(t,value);
  const valid=normalizedReply(t,value);
  assert(valid,t.key+" / "+value);
  return saveReply(s,t,valid);
}
function required(s:Conversation,key:string,value:string) {
  const review=chatReview(s);
  assert.equal(review.draft,null,s.text);
  assert.deepEqual(review.optional,[]);
  assert.equal(review.required?.key,key,s.text);
  assert.equal(normalizedReply(review.required!,"Şimdilik geç"),null);
  return answer(s,review.required,value);
}
function detail(s:Conversation,key:string,value:string) {
  const {optional,required,draft}=chatReview(s);
  assert(!required && draft,s.text);
  const t=optional.find(q=>q.key===key);
  assert(t?.optional && t.choices.includes("Şimdilik geç"),key);
  assert(!replyOf(s,key));
  return answer(s,t,value);
}
function edit(s:Conversation,key:string,value:string) {
  return answer(s,s.replies.find(r=>r.prompt.key===key)?.prompt,value);
}
const flexible="Teklifleri görmek istiyorum";
for(const [category,text] of Object.entries(cases)){
  const initial=begin(text);
  assert.equal(initial.category,category);
  const located=required(initial,"location","Ankara / Çankaya");
  const s=required(located,"budget",flexible);
  const {required:pending,draft,optional}=chatReview(s);
  assert.equal(pending,null);
  assert(draft && !draft.job && !draft.answers?.length,text);
  assert.equal(draft.categoryId,category);
  assert(optional.length && optional.every(q=>q.optional && !replyOf(s,q.key)),text);
  assert.equal(nextTurn(s)?.key,optional[0].key);
  assert.equal(toDraft(s),null,"full conversation still needs the optional replies");
  const plan=planGeneralHandoff(draft);
  assert(plan);
  assert.deepEqual(plan.skipped,[],"preview must not create skip answers");
  const {state}=plan;
  const gate=scheduleNextQuestions({
    categoryId:category,values:toResolverFieldBag(state),fieldStates:state.fields,
    rawText:text,hybridCandidates:resolveHybridQuestions(state).candidates,
    realEstateLocationComplete:Boolean(plan.realEstate),
  });
  assert.equal(gate.canEnterReview,true,category+" / "+gate.blockingFieldKeys.join(", "));
  const skipped=detail(s,optional[0].key,"Şimdilik geç");
  assert(!chatReview(skipped).optional.some(q=>q.key===optional[0].key));
  assert(!chatReview(skipped).draft?.details.includes("Şimdilik geç"));
}

const flat=begin(cases["real-estate"]);
assert.equal(flat.placePrompt.initialCity,"Ankara");
assert.equal(normalizedReply(flat.placePrompt,"Ankara"),null);
assert.equal(normalizedReply(flat.placePrompt,"Ankara / Kadıköy"),null);
assert.equal(normalizedReply(flat.budgetPrompt,"Rastgele"),null);
assert.equal(normalizedReply(flat.budgetPrompt,"Bilmiyorum"),null);
assert.equal(normalizedReply(flat.budgetPrompt,flexible),flexible);
const ready=chatReview(begin("İstanbul Kadıköy’de 2+1 kiralık daire arıyorum. Bütçem 35.000 TL."));
assert.equal(ready.draft?.district,"Kadıköy");
assert(!ready.optional.some(q=>q.key==="g-roomCount"));
// Apartment preferences are optional. Changing another reply must not
// silently discard them or carry the old neighborhood into a new district.
const rental = required(required(begin("3+1 kiralık daire arıyorum."), "location", "İstanbul / Bağcılar"), "budget", "35000");
assert.deepEqual(chatReview(rental).draft?.answers, []);
const preferences = detail(detail(rental, "g-floor", "Ara kat"), "g-buildingAge", "5 yaşına kadar");
const movedRental = edit(edit(detail(preferences, "g-neighborhoods", "Güneşli"), "budget", "37000"), "location", "Ankara / Çankaya");
const movedPlan = planGeneralHandoff(chatReview(movedRental).draft!);
assert.equal(movedPlan?.manualValues.floor, "Ara kat");
assert.equal(movedPlan?.manualValues.buildingAge, "5 yaşına kadar");
assert.equal(replyOf(movedRental, "g-neighborhoods"), undefined);
for (const text of ["Satılık arsa arıyorum.", "Kiralık villa arıyorum."]) {
  const other = required(required(begin(text), "location", "İstanbul / Bağcılar"), "budget", flexible);
  assert(!chatReview(other).optional.some(q => q.key === "g-floor"), text);
}
const specific = required(required(begin("Ara kat yeni bina şart 3+1 kiralık daire arıyorum."), "location", "İstanbul / Bağcılar"), "budget", flexible);
assert(!chatReview(specific).optional.some(q => q.key === "g-floor"));
const original=begin("İstanbul Kadıköy’de iPhone 15 Pro arıyorum. Bütçem 35.000 TL.");
const edited=edit(edit(original,"location","Ankara / Çankaya"),"budget","52500");
const correctedDraft=chatReview(edited).draft;
assert.equal(correctedDraft?.text,"Ankara Çankaya’da iPhone 15 Pro arıyorum. Bütçem 52.500 TL.");
assert.equal(planGeneralHandoff(correctedDraft!)?.common.city,"Ankara / Çankaya");
assert.equal(chatReview(edit(edited,"location","İstanbul / Beşiktaş")).draft?.text,
  "İstanbul Beşiktaş’ta iPhone 15 Pro arıyorum. Bütçem 52.500 TL.");
assert.equal(chatReview(edit(edited,"budget",flexible)).draft?.text,
  "Ankara Çankaya’da iPhone 15 Pro arıyorum. Teklifleri görmek istiyorum.");
assert.equal(chatReview(original).draft?.text,original.text);
const imported=begin("iPhone 15 Pro arıyorum.\nKonum: İstanbul / Kadıköy\nToplam bütçe: 35.000 TL");
for(const originalText of [imported,edit(edit(imported,"location","Ankara / Çankaya"),"budget","52500")]){
  const full=chatReview(originalText).draft!;
  const form=requestFormDraft(full);
  assert.equal(form.text,"iPhone 15 Pro arıyorum.");
  assert.equal(form.budget,full.budget);
  assert.equal(planGeneralHandoff(form)?.common.city,full.city+" / "+full.district);
  const note=form.text+"\nKonum: Ankara veya İstanbul\nBütçe: nakliye dâhil";
  assert.equal(requestFormDraft({...form,text:note}).text,note);
}
const ambiguous=begin("İstanbul Kadıköy’de iPhone 15 Pro arıyorum. İstanbul Kadıköy’de teslim alacağım.");
assert(chatEditWarning(ambiguous,ambiguous.placePrompt,"Ankara / Çankaya"));
const web=required(required(begin("Web sitesi yaptırmak istiyorum."),"location","Uzaktan"),"budget","35000");
assert.equal(chatReview(web).draft?.city,"Uzaktan");
assert.equal(normalizedReply(begin(cases.services).placePrompt,"Uzaktan"),null);
const dyson=required(begin("1 adet Dyson"),"g-productIdentity","Elektrikli süpürge");
assert.equal(chatReview(dyson).required?.kind,"location");
const unknown=required(begin("Bir şey arıyorum."),"g-needDescription","Bilmiyorum");
assert.equal(chatReview(unknown).required?.key,"g-needDescription");
assert.equal(chatReview(unknown).draft,null);
assert.equal(nextTurn(unknown)?.key,"g-needDescription");
for(const vague of ["Teklif istiyorum", "Fark etmez", "Başka bir şey", "İstanbul / Kadıköy", "Bütçem 35.000 TL", "35000"]){
  assert.equal(chatReview(begin(vague)).required?.key,"g-needDescription",vague);
  assert.equal(chatReview(edit(unknown,"g-needDescription",vague)).required?.key,"g-needDescription",vague);
}
// Naming an item outside the catalogue must not require a category match.
for(const s of [begin("Halı arıyorum"),required(begin("Bir şey arıyorum."),"g-needDescription","El dokuması halı")]){
  assert.equal(nextTurn(s)?.key,"location");
  const done=required(required(s,"location","İstanbul / Kadıköy"),"budget","35000");
  const draft=chatReview(done).draft;
  assert(draft && !draft.job && !draft.categoryId);
  assert.equal(draft.text,replyOf(s,"g-needDescription") ? s.text+" El dokuması halı" : s.text);
  assert.deepEqual(toDraft(done),draft);
  const plan=planGeneralHandoff(draft);
  assert.equal(plan?.common.city,"İstanbul / Kadıköy");
  assert.equal(plan?.common.budget,"35.000 TL");
}
function preference(s:Conversation,key:string,value:string) {
  const {required:t}=chatReview(s);
  assert(t?.optional && t.guided && t.choices.includes("Şimdilik geç"),s.text);
  assert.equal(t.key,"dress:"+key,s.text);
  return answer(s,t,value);
}
const dress="Düğünümde giymek için gelinlik";
const clarifiedDress=required(begin("Bir şey arıyorum."),"g-needDescription",dress);
assert.equal(chatReview(clarifiedDress).required?.key,"dress:method");
const plainDress=begin("Gelinlik arıyorum");
const rent=preference(plainDress,"method","Kiralamak");
const sized=preference(preference(rent,"cut","A kesim"),"size","38");
const dates=preference(sized,"rentalDates","12–15 Haziran 2027");
const complete=required(required(dates,"location","İstanbul / Kadıköy"),"budget","35000");
const withVeil=detail(complete,"dress:veil","Dahil olsun");
const rentalDraft=chatReview(withVeil).draft!;
assert.equal(rentalDraft.text,"Gelinlik arıyorum");
assert.deepEqual(rentalDraft.answers,[]);
assert.equal(rentalDraft.budget,"35.000 TL");
assert.deepEqual(rentalDraft.assistantReplies?.map(t=>t.answer),["Kiralamak","A kesim","38","12–15 Haziran 2027","Dahil olsun"]);
const descriptions=buildPublishDescriptions({description:dress,professionalText:dress,replies:rentalDraft.assistantReplies!,userNote:""});
for(const body of [descriptions?.description,descriptions?.professionalDescription]){
  assert(body?.includes("Gelinlik modeli A kesim") && body.includes("Kiralama tarihleri 12–15 Haziran 2027"));
}
const changedDress=edit(withVeil,"dress:method","Satın almak");
assert(!replyOf(changedDress,"dress:rentalDates"));
assert.equal(replyOf(changedDress,"dress:size"),"38");
assert.equal(replyOf(changedDress,"budget"),"35.000 TL");
assert.equal(replyOf(changedDress,"location"),"İstanbul / Kadıköy");
assert(chatReview(changedDress).optional.some(t=>t.key==="dress:condition"));
assert(!JSON.stringify(chatReview(changedDress).draft).includes("Haziran"));
const buy=preference(preference(plainDress,"method","Satın almak"),"cut","Prenses");
assert.equal(chatReview(buy).required?.key,"dress:condition");
const custom=preference(preference(plainDress,"method","Özel dikim"),"cut","Balık");
assert.equal(chatReview(custom).required?.key,"dress:fitting");
assert(!custom.general.some(q=>q.key==="dress:size" || q.key==="dress:condition"));
assert.equal(chatReview(begin("Özel dikim prenses gelinlik yaptırmak istiyorum")).required?.key,"dress:fitting");
assert.equal(chatReview(begin("Kiralık 38 beden A kesim gelinlik arıyorum")).required?.key,"dress:rentalDates");
assert.equal(chatReview(begin("Kiralık 38 beden A kesim gelinlik, 15 Haziran 2027")).required?.key,"location");
const purchaseOnly=begin("Kiralık gelinlik değil, satın almak istiyorum");
assert(purchaseOnly.general.some(q=>q.key==="dress:condition"));
assert(!purchaseOnly.general.some(q=>q.key==="dress:rentalDates" || q.key==="dress:method"));
assert(!begin("Gelinlik değil, duvak arıyorum").general.some(q=>q.key.startsWith("dress:")));
assert.equal(chatReview(begin("Askılı gelinlik arıyorum")).required?.key,"dress:method");
assert.equal(begin("Askılık arıyorum").category,"furniture");
let skippedDress=begin("İstanbul'da gelinlik arıyorum, bütçem 35.000 TL.");
for (const key of ["method","cut","size","readyBy"]) skippedDress=preference(skippedDress,key,"Şimdilik geç");
assert.equal(chatReview(skippedDress).draft?.city,"İstanbul");
assert.equal(chatReview(skippedDress).draft?.assistantReplies,undefined);
assert(!chatReview(skippedDress).draft?.details.includes("Şimdilik geç"));
for(const text of ["Gelinlik fotoğrafçısı arıyorum","Gelinlik tadilatı","Gelinliğim için duvak","Gelinlik kılıfı","Gelinlik dükkânı kiralamak istiyorum"]){
  assert(!begin(text).general.some(q=>q.key.startsWith("dress:")),text);
}
assert.equal(chatReview(begin("Gelinlik için katalog bastırmak istiyorum")).required?.kind,"product");
assert.equal(begin("Gelinlik satıyorum").blocked,true);
const clarified=required(unknown,"g-needDescription","Kiralık daire arıyorum.");
assert.equal(chatReview(clarified).required?.requireDistrict,true);
const specified=edit(clarified,"g-needDescription","İstanbul Kadıköy’de 2+1 kiralık daire arıyorum. Bütçem 35.000 TL.");
assert.equal(chatReview(specified).draft?.district,"Kadıköy");
const corrected=edit(specified,"g-needDescription","Ankara'da bir kiralık daire arıyorum.");
assert.equal(chatReview(corrected).required?.initialCity,"Ankara");
assert.equal(replyOf(corrected,"budget"),undefined);
const printing=edit(clarified,"g-needDescription","İstanbul'a 7 günde 1.000 adet cepli dosya bastırmak istiyorum.");
assert.equal(chatReview(required(printing,"product","Cepli dosya")).required?.key,"partner");
for(const text of ["Arabamı satıyorum","Matbaa makinesi satıyorum"]){
  assert.deepEqual(chatReview(begin(text)),{required:null,optional:[],draft:null});
}

const intro=required(begin("Cepli dosya bastıracağım."),"product","Cepli dosya");
const order=required(required(intro,"amount","1.000 adet"),"location","İstanbul / Zeytinburnu");
assert.equal(normalizedReply(chatReview(order).required!,"-7 gün"),null);
const production=required(required(order,"time","7 gün"),"partner","Kendi bünyesinde üretsin");
let paper=required(production,"budget",flexible);
const first=chatReview(paper);
assert.deepEqual(first.draft?.job,{productId:"cepli-dosya",quantity:1000,unit:"adet",city:"İstanbul",
  days:7,allowPartner:false,operations:["Özel kesim"]});
assert.equal(first.optional[0].key,"format");
const alternate=detail(paper,"format","Farklı ölçü");
assert.equal(chatReview(alternate).optional[0].key,"insert");
const insert=detail(alternate,"insert","17 × 24 cm");
const revised=edit(insert,"format","Evet, A4");
assert.equal(replyOf(revised,"insert"),undefined);
const finished=detail(revised,"finish","Mat selefon");
assert.deepEqual(chatReview(finished).draft?.job?.operations,["Mat selefon","Özel kesim"]);
const switched=edit(finished,"product","Kilitli e-ticaret kutusu");
assert.equal(replyOf(switched,"finish"),undefined);
assert.equal(chatReview(switched).required?.key,"partner");
assert.equal(chatReview(switched).draft,null);
const moved=edit(edit(finished,"location","Ankara"),"location","Ankara / Çankaya");
assert.equal(chatReview(moved).draft?.job?.city,"Ankara");
assert.equal(chatReview(moved).draft?.district,"Çankaya");
for(const t of first.optional)paper=detail(paper,t.key,"Şimdilik geç");
assert.deepEqual(chatReview(paper).draft,first.draft);
assert.deepEqual(toDraft(paper),first.draft);
const known=required(begin("İstanbul Zeytinburnu’na 7 günde 1.000 adet cepli dosya, cep ayrı yapıştırılacak."),"product","Cepli dosya");
const confirm=required(required(known,"partner","İş ortağı olabilir"),"budget","30.000 TL");
assert(!chatReview(confirm).optional.some(t=>t.key==="pocket"));
assert(chatReview(confirm).draft?.job?.operations.includes("Cep yapıştırma"));
const revisedPrint=edit(edit(edit(confirm,"location","Ankara / Çankaya"),"amount","2500"),"time","14 gün");
assert.equal(chatReview(revisedPrint).draft?.text,"Ankara Çankaya’ya 14 günde 2.500 adet cepli dosya, cep ayrı yapıştırılacak.");
// The quick buttons state an intent. Only explicit buyer replies may set
// model, room count and print run. Check the same path as the chat entry.
for (const { id, text } of starters) {
  assert.equal(chatCategory(text), null, text);
  const initial = begin(text);
  assert.equal(initial.category, id);
  assert.equal(initial.replies.length, 0);
  assert.doesNotMatch(text, /\d/);
  if (id === "printing") {
    const matches = productHints(text);
    assert.deepEqual(matches.map(p => p.name), ["Cepli dosya"]);
    const selected = saveReply(initial, productTurn(text), matches[0].name);
    const amount = required(selected, "amount", "750");
    const delivery = required(required(amount, "location", "İstanbul / Bağcılar"), "time", "7 gün");
    const complete = required(required(delivery, "partner", "İş ortağı olabilir"), "budget", flexible);
    assert.equal(requestFormDraft(chatReview(complete).draft!).job?.quantity, 750);
    continue;
  }
  const prompt = chatReview(initial).required;
  const phone = id === "technology";
  assert(prompt && prompt.optional && prompt.opening);
  assert.equal(prompt.key, phone ? "g-brand" : "g-roomCount");
  assert(prompt.choices.includes("Fark etmez") && prompt.choices.includes("Şimdilik geç"));
  const located = required(answer(initial, prompt, phone ? "Samsung Galaxy S24" : "2+1"), "location", "İstanbul / Bağcılar");
  const complete = required(located, "budget", "35000");
  const fields = planGeneralHandoff(requestFormDraft(chatReview(complete).draft!))!.state.fields;
  if (phone) {
    assert.equal(fields.brand.value, "Samsung");
    assert.equal(fields.model.value, "Galaxy S24");
    const revised = edit(complete, prompt.key, "iPhone 16");
    assert.equal(planGeneralHandoff(chatReview(revised).draft!)!.state.fields.model.value, "iPhone 16");
    assert.doesNotMatch(chatReview(revised).draft!.text, /Samsung|S24/);
  } else assert.equal(fields.roomCount.value, "2+1");
  for (const choice of ["Fark etmez", "Şimdilik geç"]) {
    const open = chatReview(edit(complete, prompt.key, choice)).draft!;
    assert.equal(open.text, text);
    const plan = planGeneralHandoff(open)!;
    const key = phone ? "brand" : "roomCount";
    if (choice === "Fark etmez") assert.equal(plan.state.fields[key].kind, "ANY");
    else {
      assert(plan.skipped.includes(key));
      assert(!plan.state.fields[key]?.value);
    }
    if (phone) assert.equal(plan.state.fields.model.kind, "UNKNOWN");
  }
}
console.log("Maira kısa akışı doğrulandı. 11 kategori, yayın koşulları, önizleme, ayrıntılar, değişiklikler ve kapsam dışı talepler.");
