// Uses the browser's real text parser, question scheduler, reply planner and draft.
// No requests are published and no model, database or external service is invoked.
import assert from "node:assert/strict";
import {
  begin, nextTurn, normalizedReply, replyOf, saveReply, toDraft, type Conversation, type Turn,
} from "../src/lib/printing/chat";
import { canonicalKey } from "../src/lib/printing/general-questions";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { syncFromBrowse, syncFromText } from "../src/lib/request-composer/sync";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";

function answer(s: Conversation, t: Turn | null | undefined, value: string) {
  assert.ok(t, value);
  const normalized=normalizedReply(t,value);
  assert.ok(normalized, t.question+" / "+value);
  return saveReply(s,t,normalized);
}
function edit(s: Conversation, key: string, value: string) {
  return answer(s, s.replies.find(r=>canonicalKey(r.prompt)===key)?.prompt, value);
}
function finish(s: Conversation, custom:Record<string,string>={}) {
  const fallback:Record<string,string>={city:"İstanbul / Zeytinburnu",budget:"Teklifleri görmek istiyorum"};
  for(let i=0;i<17;i++){
    const t=nextTurn(s);
    if(!t){
      assert.ok(toDraft(s),s.text);
      assert.equal(toDraft(s)?.job,undefined);
      return s;
    }
    const key=canonicalKey(t);
    assert.equal(replyOf(s,t.key),undefined,t.key);
    assert.equal(toDraft(s),null);
    assert.notEqual(t.kind,"product");
    if (t.optional) assert.ok(t.choices.includes("Şimdilik geç"),key);
    const value=custom[key]??fallback[key]??(t.optional?"Şimdilik geç":t.choices[0]);
    assert.ok(value,t.key);
    s=answer(s,t,value);
  }
  throw Error("Unfinished "+s.text);
}

const roots = new Set<string>();
function request(category:string,text:string,custom:Record<string,string>={}){
  const initial=begin(text);
  assert.equal(initial.category,category,text);
  const done=finish(initial,custom);
  const draft=toDraft(done)!;
  assert.equal(draft.categoryId,category);
  assert.ok(draft.city&&draft.budget,text);
  assert.equal(draft.categorySelected,false);
  assert.equal(new Set(done.replies.map(r=>r.prompt.key)).size,done.replies.length);
  assert.ok(!draft.details.includes("Şimdilik geç"));
  roots.add(category);
  return done;
}
const car=request("automotive","Toyota Corolla arıyorum.",{
  condition:"İkinci el",modelYear:"2021 ve üzeri",mileage:"80.000 km",fuel:"Benzin",transmission:"Otomatik",
});
assert.equal(replyOf(car,"g-transmission"),"Otomatik");
const electric=edit(car,"fuel","Elektrik");
assert.equal(replyOf(electric,"g-transmission"),undefined);
assert.equal(replyOf(electric,"g-mileage"),"80.000 km");
const fresh=edit(car,"condition","Sıfır");
assert.equal(replyOf(fresh,"g-mileage"),undefined);
assert.equal(replyOf(fresh,"g-modelYear"),undefined);
assert.equal(replyOf(fresh,"location"),"İstanbul / Zeytinburnu");
assert.ok(toDraft(fresh));
const tires=request("automotive","205/55 R16 kış lastiği arıyorum, 4 adet.");
for(const key of ["tireSize","tireSeason","tireQuantity"])assert.equal(replyOf(tires,"g-"+key),undefined);

const fridge=request("appliances","Buzdolabı arıyorum.",{fridgeCapacity:"400–500 litre",brand:"Fark etmez",quantity:"2"});
assert.equal(toDraft(fridge)?.answers?.find(a=>a.key==="fridgeCapacity")?.value,"400-500 L");
assert.equal(toDraft(fridge)?.answers?.find(a=>a.key==="brand")?.value,"no_preference");
assert.equal(toDraft(fridge)?.quantity,"2 adet");
assert.equal(replyOf(request("appliances","300 lt buzdolabı arıyorum."),"g-fridgeCapacity"),undefined);

const moving=request("services","Evimi boyatmak için usta arıyorum.",{paintArea:"Tüm ev",delivery:"2 hafta içinde"});
assert.equal(toDraft(moving)?.delivery,"2 hafta içinde");
assert.equal(replyOf(moving,"g-paintArea"),"Tüm ev");
assert.equal(normalizedReply(moving.placePrompt,"Uzaktan"),null);
const web=request("services","Web sitesi yaptırmak istiyorum.",{city:"Uzaktan"});
assert.equal(toDraft(web)?.city,"Uzaktan");
assert.equal(replyOf(web,"g-jobSize"),undefined);
assert.equal(toDraft(edit(web,"city","Ankara / Çankaya"))?.district,"Çankaya");
assert.ok(toDraft(web)?.answers?.some(a=>a.key==="delivery"&&a.value==="skip_optional"));
const clean=request("services","İstanbul Zeytinburnu semtinde 2+1 evime 100 metrekare için ev temizliği istiyorum.");
assert.equal(replyOf(clean,"g-homeCleaningSize"),undefined);

const flat=request("real-estate","Ankara'da 3+1 kiralık daire arıyorum.",{city:"Ankara / Çankaya",neighborhoods:"Ayrancı"});
assert.equal(flat.placePrompt.initialCity,"Ankara");
assert.equal(normalizedReply(flat.placePrompt,"Ankara"),null);
assert.equal(normalizedReply(flat.placePrompt,"Ankara / Kadıköy"),null);
assert.equal(replyOf(flat,"g-roomCount"),undefined);
const relocated=edit(flat,"city","İstanbul / Kadıköy");
assert.equal(replyOf(relocated,"g-neighborhoods"),undefined);
assert.equal(toDraft(finish(relocated))?.district,"Kadıköy");
const home=request("real-estate","Ev arıyorum.",{listingType:"Kiralık",propertyType:"Daire",roomCount:"2+1"});
assert.equal(replyOf(home,"g-roomCount"),"2+1");
assert.equal(replyOf(edit(home,"propertyType","Arsa"),"g-roomCount"),undefined);

const phone=request("technology","iPhone 15 Pro 256 GB arıyorum.",{condition:"İkinci el"});
assert.equal(replyOf(phone,"g-storageCapacity"),undefined);
assert.deepEqual(toDraft(phone)?.answers?.find(a=>a.key==="condition")?.display,"İkinci el");
const known=request("technology","2 adet ikinci el Samsung telefon arıyorum.");
assert.equal(replyOf(known,"g-condition"),undefined);
assert.equal(toDraft(known)?.quantity,"2 adet");
assert.equal(toDraft(edit(known,"quantity","4"))?.quantity,"4 adet");
const software=request("technology","API / entegrasyon arıyorum.");
for(const key of ["brand","condition","quantity"])assert.equal(replyOf(software,"g-"+key),undefined);
const support=request("health","Katlanabilir tekerlekli sandalye arıyorum.",{supportProductUsage:"Evde kullanım"});
assert.equal(toDraft(support)?.answers?.find(a=>a.key==="supportProductUsage")?.value,"Ev");
const custom=request("furniture","6 kişilik yemek masası arıyorum.",{brand:"Ustanın kendi üretimi"});
assert.equal(toDraft(custom)?.answers?.find(a=>a.key==="brand")?.value,"Ustanın kendi üretimi");
const machine=request("machinery","CNC torna makinesi arıyorum.",{dimensions:"500 × 800 mm"});
assert.equal(replyOf(machine,"g-dimensions"),"500 × 800 mm");
const cookware=request("home-kitchen","Döküm tencere arıyorum.",{cooktopCompatibility:"İndüksiyon"});
assert.equal(replyOf(cookware,"g-material"),undefined);
assert.equal(replyOf(cookware,"g-cooktopCompatibility"),"İndüksiyon");
const diaper=request("baby","4 numara bebek bezi arıyorum.");
assert.equal(replyOf(diaper,"g-diaperSize"),undefined);
assert.equal(replyOf(diaper,"g-condition"),undefined);
const baby=request("baby","Bebek arabası arıyorum.",{strollerType:"Baston puset"});
assert.equal(toDraft(baby)?.answers?.find(a=>a.key==="strollerType")?.value,"Baston");
assert.equal(roots.size,10);

// Previewing the same optional topics must not affect the production gate or overwrite answers.
const text="Cep telefonu arıyorum.";
const seed=syncFromText(null,text).state;
const input={categoryId:seed.categoryId!,rawText:text,values:toResolverFieldBag(seed),
  hybridCandidates:resolveHybridQuestions(seed).candidates,fieldStates:seed.fields};
const original=scheduleNextQuestions(input);
const preview=scheduleNextQuestions({...input,previewRecommended:true});
assert.ok(preview.recommended.length>0);
assert.equal(original.recommended.length,0);
assert.equal(preview.canEnterReview,false);
assert.deepEqual({...preview,recommended:[]},original);
const selected=syncFromBrowse(seed,{key:"brand",value:"Samsung"}).state;
const picked=finish(begin(text,undefined,selected));
assert.equal(toDraft(picked)?.categorySelected,true);
assert.equal(toDraft(picked)?.answers?.find(a=>a.key==="brand")?.value,"Samsung");
assert.equal(replyOf(picked,"g-brand"),undefined);
assert.equal(normalizedReply(picked.budgetPrompt,"Rastgele"),null);
assert.equal(toDraft(begin("Arabamı satıyorum")),null);
console.log("Maira sohbeti doğrulandı. 10 kategori, atlanan sorular, alan düzeltmeleri, ilçe, uzaktan çalışma, bütçe ve yayın koşulları.");
