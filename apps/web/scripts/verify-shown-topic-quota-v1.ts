import assert from 'node:assert/strict';
import { scheduleNextQuestions } from '@/lib/request-composer/v2/question-scheduler';
// "Ne istiyorsunuz" sorusu (2026-12-02) ürün konusu değildir; burada cevaplanmış sayılır ki ölçülen ürün konuları olsun.
const input={categoryId:'furniture',needType:'product',hybridCandidates:[],values:{quantity:'10 adet',budget:'20000 TL',city:'Ankara',needType:'product'}};
const first=scheduleNextQuestions(input).visible[0];assert(first?.consumesProductTopic);
const shown=[first.fieldKey];
const same=scheduleNextQuestions({...input,shownTopicKeys:shown,activeShownTopicKey:first.fieldKey});
assert.equal(same.visible[0].fieldKey,first.fieldKey);
const second=scheduleNextQuestions({...input,shownTopicKeys:shown,optionalSkippedKeys:shown}).visible[0];
assert(second?.consumesProductTopic);assert.notEqual(first.fieldKey,second.fieldKey);
const both=[first.fieldKey,second.fieldKey];
assert.equal(scheduleNextQuestions({...input,shownTopicKeys:both,activeShownTopicKey:second.fieldKey,optionalSkippedKeys:shown}).visible[0].fieldKey,second.fieldKey);
// Kurucu (2026-11-30, "alışılagelmiş hangisi ise o olsun"): iki ürün konusu
// bütçesi kalktı. Atlanan konu geri gelmez, sıradaki konu sorulur; bütün
// konular bitince ekran boşalır. Ekranda en çok üç soru durur.
const afterTwo=scheduleNextQuestions({...input,shownTopicKeys:both,optionalSkippedKeys:both}).visible;
assert(afterTwo.length>0&&afterTwo.every(q=>!both.includes(q.fieldKey)),'third topic follows two skipped topics');
const skipped:string[]=[];let guard=0;
for(;;){const s=scheduleNextQuestions({...input,shownTopicKeys:skipped,optionalSkippedKeys:skipped});assert(s.visible.length<=3,'at most three on screen');const next=s.visible.find(q=>!skipped.includes(q.fieldKey));if(!next)break;assert(guard++<40,'skip loop terminates');skipped.push(next.fieldKey);}
assert.equal(new Set(skipped).size,skipped.length);assert(skipped.length>2,'more than two topics are asked');
assert.equal(scheduleNextQuestions({...input,shownTopicKeys:skipped,optionalSkippedKeys:skipped}).visible.length,0);
assert.equal(scheduleNextQuestions({...input,shownTopicKeys:[...both,...both]}).visible[0].fieldKey,first.fieldKey);
assert.equal(scheduleNextQuestions({...input,shownTopicKeys:['old_plan_topic_1','old_plan_topic_2']}).visible[0].fieldKey,first.fieldKey);
assert.equal(scheduleNextQuestions({...input,shownTopicKeys:['quantity','budget','city']}).visible[0].fieldKey,first.fieldKey);
console.log(`12 shown-topic checks passed: active control, skip order, ${skipped.length} topics asked once each, old shown keys do not hide topics.`);
