import assert from "node:assert/strict";
import type { AdvisorInput } from "../src/lib/maira/advisor";
import { estimateAiCost } from "../src/lib/ai/ai-prices";
import { refineGuide } from "../src/lib/maira/refine-guide";
import { writeGuideWith } from "../src/server/maira-advisor/guide-core";
import { setAiUsageSink, type AiUsageEvent } from "../src/server/ai/usage-sink";
import { resetAiToolStateForTests } from "../src/server/ai/openai-json-core";

const bag: AdvisorInput = {
  text: "1.000 adet 27 × 37 × 9 cm, 250 g kuşe, mat selefonlu ip saplı karton çanta bastırmak istiyorum.",
  product: "İp saplı karton veya kraft çanta", category: "printing",
  quantity: "1.000 adet", budget: "48.500 TL", city: "İstanbul", district: "Fatih",
  answers: [{question:"Bütçe",answer:"48.500 TL"}], details:"Kâğıt · Kuşe\nBütçe · 48.500 TL",
};
const config = {enabled:true,apiKey:"fake-fixture-key",model:"gpt-6-luna",baseUrl:"https://api.openai.com/v1"};
let calls = 0, peak = 0;
const events: AiUsageEvent[] = [];
const prompts = new Set<string>();
function mock(output: unknown, status = 200): typeof fetch {
  return async (url, init) => {
    calls++;
    assert.equal(url,"https://api.openai.com/v1/chat/completions");
    const request = JSON.parse(String(init?.body));
    assert.equal(request.model,"gpt-6.1-terra");
    assert.equal(request.reasoning_effort,"low");
    assert.equal(request.max_completion_tokens,1200);
    assert.equal(request.store,false);
    assert.equal(request.stream,false);
    assert.equal(request.response_format.json_schema.name,"talepo_maira_advisor");
    assert.equal(request.response_format.json_schema.strict,true);
    const schema = request.response_format.json_schema.schema;
    assert.equal(schema.additionalProperties,false);
    assert.deepEqual(schema.required,["focus"]);
    assert.deepEqual(Object.keys(schema.properties), ["focus"]);
    assert(schema.properties.focus.enum.includes("general"));
    const user = request.messages[1].content;
    assert.doesNotMatch(user,/Bütçe|48\.500|İstanbul|Fatih|555|example|private|gizli/iu);
    const limit = estimateAiCost(request.model,{inputTokens:Buffer.byteLength(JSON.stringify(request))+512,cachedTokens:0,outputTokens:request.max_completion_tokens});
    assert(limit !== null && limit < 0.014);
    peak = Math.max(peak,limit);
    prompts.add(request.messages[0].content);
    return Response.json({choices:[{message:{content:JSON.stringify(output)}}],usage:{prompt_tokens:624,completion_tokens:120}}, {status});
  };
}
async function tests(){
  setAiUsageSink(e=>events.push(e));
  const advice = await writeGuideWith(config,bag,mock({focus:"bag"}));
  assert.doesNotMatch(JSON.stringify(advice), /[0-9×%]|standart|kesin|hesapla|ölçün/);
  assert.match(advice.reason,/matbaa teyit/);
  assert.match(advice.alternative,/Aynı ölçü/);
  assert.match(advice.spec,/bıçak/);
  assert.equal(calls,1);
  assert.equal(events.length,1);
  assert.equal(events[0].feature,"talepo_maira_advisor");
  assert.equal(events[0].inputTokens,624);
  assert.equal(events[0].outputTokens,120);
  const details = advice.choices.map(choice=>refineGuide(bag,advice,choice)?.check);
  assert.equal(new Set(details).size,3);
  assert(details.every(Boolean));
  assert.match(refineGuide(bag,advice,"Kutulu ürün")!.spec,/taşıma kapasitesi/);
  assert.equal(refineGuide(bag,advice,"Şimdilik geç"),null);
  assert.equal(refineGuide(bag,advice,"Bence daha küçük bir numune de kesinlikle sığar")?.alternative,"");
  assert.equal(refineGuide(bag,advice,"Daha küçük bir numune sığar"),null);
  for (const reply of ["Hayır ben bu şekilde istiyorum","İlk tercihim kalsın","Alternatif istemiyorum","Hayır"]) {
    assert.equal(refineGuide(bag,advice,reply)?.alternative,"");
  }
  assert.equal(calls,1);
  const other = ["technology","machinery","real-estate","furniture","home-kitchen","health","baby","automotive","services","appliances"];
  for(const category of other){
    const input = {...bag,category,text:"Ürün istiyorum. Tel 0555 555 55 55 ve info@example.org www.example.org 48.500 TL"};
    if (category==="health") input.text="gizli tıbbi bilgi";
    const result = await writeGuideWith(config,input,mock({focus:category}));
    assert.doesNotMatch(JSON.stringify(result), /[0-9×%]|standart|kesin|hesapla|ölçün/);
    assert.equal(result.choices.length,result.guidance?.length);
    assert.equal(new Set(result.guidance).size,result.choices.length);
    for (const choice of result.choices) assert(refineGuide(input,result,choice)?.check);
    if (category === "health" || category === "baby") assert.equal(result.alternative,"");
  }
  assert.equal(prompts.size,11);
  assert.equal(calls,11);
  for(const text of ["27x37x9cm","27 37 9","27*37*9 cm", "270×370×90 mm","26x36x8", "35 x 50 cm standarttır, daha büyüğü kesin sığmaz", "karton çanta"]){
    assert.deepEqual(await writeGuideWith(config,{...bag,text},mock({focus:"bag"})),advice);
  }
  for(const text of ["Ölçüler kesin","alternatif istemiyorum","küçültmeyin","Ölçüler değişmesin","Hayır bu şekilde istiyorum"]){
    assert.equal((await writeGuideWith(config,{...bag,text},mock({focus:"bag"}))).alternative,"");
    assert.equal((await writeGuideWith(config,{...bag,text,category:"furniture"},mock({focus:"furniture"}))).alternative,"");
  }
  for(const product of ["Bez çanta","Karton kutu","Özel ambalaj","Karton kılıf","Kraft zarf"]) {
    await assert.rejects(writeGuideWith(config,{...bag,product},mock({focus:"bag"})),/invalid/);
  }
  for(const [text,keyword] of [["Dosya taşıyacağız.","Dosya"],["Kutulu ürün","Kutu"],["Tekstil ürünü","Paketli"]]){
    const auto = await writeGuideWith(config,{...bag,text:bag.text+" "+text},mock({focus:"bag"}));
    assert.ok(auto.spec.startsWith(keyword));
    const changed = refineGuide(bag,auto,"Kutulu ürün")!;
    assert.ok(changed.spec.startsWith("Kutu"));
    assert.equal(changed.spec.split("yerleşimini").length,2);
  }
  const nonBag={...bag,category:"services",text:"Kurumsal web sitesi istiyorum."};
  assert.match((await writeGuideWith(config,nonBag,mock({focus:"web"}))).spec,/barındırma/);
  assert.match((await writeGuideWith(config,{...nonBag,text:nonBag.text+" Haftalık güncelleme"},mock({focus:"web"}))).check,/paneli/);
  const auto = {...bag,category:"automotive",product:"",text:"Katlanır ayna ve kış lastikleri olan otomobil"};
  await assert.rejects(writeGuideWith(config,auto,mock({focus:"part"})),/invalid/);
  const part = {...auto,text:"Aracıma fren balatası arıyorum"};
  const partGuide = await writeGuideWith(config,part,mock({focus:"part"}));
  assert.equal(refineGuide(part,partGuide,"Yalnızca parça")?.alternative,"");
  assert.equal((await writeGuideWith(config,{...part,text:part.text+" montaj istemiyorum"},mock({focus:"part"}))).alternative,"");
  assert.match((await writeGuideWith(config,{...bag,category:"automotive",product:"Fren balatası"},mock({focus:"part"}))).spec,/araca uyum/);
  assert.equal((await writeGuideWith(config,bag,mock({focus:"general"}))).alternative,"");
  for(const focus of ["bag","__proto__","constructor",true,[],{},null]) {
    await assert.rejects(writeGuideWith(config,nonBag,mock({focus})),/invalid/);
  }
  for (const reason of ["En az %10 indirim", "Kesinlikle sığar", "Açıklama 50 TL", "https://example.org","haberver@example.org","Birim başına 1.000 lira", "Beni 0555 555 55 55 ile arayın", "Yeni ölçü 815 mm", "Küçük çanta standarttır"]) {
    await assert.rejects(writeGuideWith(config,bag,mock({focus:"bag",reason})),/invalid/,reason);
  }
  await assert.rejects(writeGuideWith(config,bag,mock({},503)),/unavailable/);
  const attempts=calls;
  await assert.rejects(writeGuideWith(config,{...bag,text:"A".repeat(20000)},mock({focus:"bag"})),/invalid/);
  await assert.rejects(writeGuideWith(config,{...bag,category:"__proto__"},mock({focus:"bag"})),/invalid/);
  await assert.rejects(writeGuideWith({...config,enabled:false},bag,mock({focus:"bag"})),/disabled/);
  await assert.rejects(writeGuideWith({...config,baseUrl:"https://example.invalid"},bag,mock({focus:"bag"})),/disabled/);
  assert.equal(calls,attempts);
  assert.equal(events.filter(e=>!e.ok).length,1);
  console.log("PASS 11 sectors, only approved checks, no fabricated sizes / savings, local refinements, provider guard, usage events. Mock ceiling USD", peak);
}
void tests().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{setAiUsageSink(null);resetAiToolStateForTests()});
