// In-memory round trips only. No credentials, browser storage, API or billing.
import assert from "node:assert/strict";
import { begin, chatReview, normalizedReply, replyOf, requestFormDraft, saveReply, type Conversation } from "../src/lib/printing/chat";
import { printCommonFields } from "../src/lib/printing/handoff";
import { planGeneralHandoff } from "../src/lib/printing/general-handoff";
import { captureChat, restoreChat, type ChatSnapshot } from "../src/lib/request-composer/chat-resume";
import { starters } from "../src/lib/request-composer/chat-starters";
import { draftAnswersFromFields, parseRequestDraft } from "../src/lib/request-composer/request-draft";
import { chatRoots, chooseTile, seedChatWalk } from "../src/lib/request-composer/chat-browser";
import { createBrowseWalkState } from "../src/lib/request-composer/ui-helpers";
import { buildTileFollowUp } from "../src/lib/request-composer/v2/tile-follow-up";

const now = Date.now();
const empty = (text: string): ChatSnapshot => ({v:1, savedAt: now, text});
function answer(s: Conversation, key: string, value: string) {
  const review = chatReview(s);
  const turn = [review.required, ...review.optional, ...s.replies.map(r => r.prompt)].find(t => t?.key === key);
  assert(turn, s.text + " " + key);
  const valid = normalizedReply(turn, value);
  assert(valid, value);
  return saveReply(s, turn, valid);
}

function check(s: Conversation) {
  const draft = chatReview(s).draft;
  assert(draft, s.text);
  const form = requestFormDraft(draft);
  const plan = planGeneralHandoff(form);
  const snapshot: ChatSnapshot = {
    ...empty(form.text), pendingPublish: true, chatAnswers: captureChat(s),
    ...(form.job ? {
      printingHandoff: { ...form, job: form.job }, categoryOverride:"printing", categoryLockedByUser:true,
      commonDraft: {...printCommonFields(form.job), budget:form.budget!},
    } : {
      commonDraft: plan?.common, canonicalAnswers: draftAnswersFromFields(plan?.state.fields),
      realEstateDraft: plan?.realEstate ?? undefined, manualValues: plan?.manualValues,
      categoryOverride: plan?.selection, categoryLockedByUser: !!plan?.selection, chatSubcategory: form.subcategorySlug,
    }),
  };
  const parsed = parseRequestDraft(JSON.stringify(snapshot), now);
  assert(parsed);
  const category = form.job ? "printing" : form.categoryId!;
  const restored = restoreChat(parsed, [category]);
  assert(restored, "missing " + s.text);
  assert.deepEqual(chatReview(restored).draft, draft, s.text);
  assert.equal(restoreChat(parsed, []), null);
  return snapshot;
}
const base = (s:Conversation) => answer(answer(s, "location", "İstanbul / Bağcılar"), "budget", "35000");
// The old planner asked for another description even after "Gelinlik arıyorum".
const item = "Gelinlik arıyorum";
const description = "Düğünümde giymek için gelinlik";
const resumed = restoreChat({...empty(item), chatAnswers:{text:item, selection:undefined,
  replies:[["g-needDescription",description]]}});
assert(resumed);
assert.equal(chatReview(resumed).required?.key,"dress:method");
const rentalDress = answer(answer(resumed,"dress:method","Kiralamak"),"dress:cut","A kesim");
const partialDress = restoreChat({...empty(item),chatAnswers:captureChat(rentalDress)});
assert(partialDress);
assert.equal(chatReview(partialDress).required?.key,"dress:size");
const completed = base(answer(answer(partialDress,"dress:size","38"),"dress:rentalDates","12–15 Haziran 2027"));
const dressDraft = chatReview(completed).draft;
assert.equal(dressDraft?.text,item+" "+description);
const restoredDress = restoreChat({...empty(dressDraft.text),chatAnswers:captureChat(completed)});
assert(restoredDress);
assert.deepEqual(chatReview(restoredDress).draft,dressDraft);
const oldDress = restoreChat({...empty(item),chatAnswers:{text:item,selection:undefined,
  replies:[["location","İstanbul / Bağcılar"],["budget","35.000 TL"]]}});
assert(oldDress);
assert.equal(chatReview(oldDress).draft?.budget,"35.000 TL");
assert(chatReview(oldDress).optional.some(q=>q.key==="dress:method"));
for (const text of [
  "Toyota Corolla arıyorum.", "Buzdolabı arıyorum.", "iPhone 15 Pro 256 GB arıyorum.",
  "6 kişilik yemek masası arıyorum.", "CNC torna makinesi arıyorum.", "Döküm tencere arıyorum.",
  "Katlanabilir tekerlekli sandalye arıyorum.", "Bebek arabası arıyorum.", "Evimi boyatmak için usta arıyorum.",
]) check(base(begin(text)));

for (const {text, id, preference} of starters) {
  const first = begin(text);
  const initial = restoreChat({...empty(text), chatAnswers:captureChat(first)}, [id]);
  assert(initial);
  assert.equal(chatReview(initial).required?.key, preference ?? "product");
  if (!preference) {
    let s = answer(first,"product","Cepli dosya");
    assert.equal(chatReview(restoreChat({...empty(text),chatAnswers:captureChat(s)})!).required?.key,"amount");
    s = answer(answer(s,"amount","2575"),"location","İstanbul / Zeytinburnu");
    s = answer(answer(answer(s,"time","7 gün"),"partner","Kendi bünyesinde üretsin"),"budget","37500");
    s = answer(answer(answer(s,"format","Farklı ölçü"),"insert","17 × 24 cm"),"finish","Mat selefon");
    const print = check(s);
    const old = restoreChat({...print, chatAnswers:undefined});
    assert(old, "old print");
    assert(restoreChat({...print, chatAnswers:undefined, commonDraft:undefined}));
    assert.deepEqual(chatReview(old).draft, chatReview(s).draft);
    assert.equal(restoreChat({...print, printingHandoff:null}),null);
    assert.equal(restoreChat({...print, printingHandoff:{...print.printingHandoff!, job:{...print.printingHandoff!.job,quantity:42}}}),null);
    continue;
  }
  for (const choice of ["Şimdilik geç","Fark etmez", id === "technology" ? "Samsung Galaxy S24" : "2+1"]) {
    const s = base(answer(first,preference,choice));
    check(s);
    check({...s,replies:s.replies.filter(r => r.prompt.key !== preference)});
  }
}
const rental = answer(answer(base(begin("3+1 kiralık daire arıyorum.")), "g-floor", "Ara kat"), "g-buildingAge", "5 yaşına kadar");
const legacy = restoreChat({...check(rental), chatAnswers: undefined});
assert(legacy);
assert.equal(replyOf(legacy,"g-floor"),"Ara kat");
assert.equal(replyOf(legacy,"g-buildingAge"),"5 yaşına kadar");
const edited = begin("İstanbul Kadıköy’de iPhone 15 Pro arıyorum. Bütçem 35.000 TL.");
check(answer(answer(edited,"location","Ankara / Çankaya"),"budget","52500"));
for (const root of chatRoots()) {
  if (root.categoryId === "printing") continue;
  let walk = chooseTile(createBrowseWalkState(),root);
  for (let step = buildTileFollowUp(walk); step; step = buildTileFollowUp(walk)) {
    walk = chooseTile(walk,step.options[0]);
  }
  const {text,state} = seedChatWalk(walk);
  const s = begin(text, undefined, state);
  const restored = restoreChat({...empty(text),chatAnswers:captureChat(s)});
  assert.equal(restored?.category, s.category, text);
  assert(restored?.categorySelected);
}
const bad = empty("Telefon arıyorum.");
for(const data of [null, {text:bad.text},
  {text:bad.text, replies:[], selection:{category:"technology",subcategory:null,fields:[["advisor","secret"]] }},
 {text:bad.text,replies:[["__proto__","1"]]},
  {text:bad.text,replies:[["location","Olmayan şehir"]]}, {text:bad.text,replies:[["g-brand","a"],["g-brand","b"]]}]) {
  assert.equal(restoreChat({...bad, chatAnswers:data} as ChatSnapshot),null);
}
console.log("Maira drafts passed across all 11 categories, starter choices, edits, older drafts and unsupported inputs.");
