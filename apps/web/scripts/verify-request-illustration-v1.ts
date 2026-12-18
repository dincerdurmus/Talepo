import assert from "node:assert/strict";
import { illustrationPrompt, imageLimit, visualFacts } from "../src/lib/request/illustration";
import { renderIllustration } from "../src/server/ai/request-illustration";
import { resolveRequestCardMedia } from "../src/lib/panel/request-card-media";
import { setAiUsageSink, type AiUsageEvent } from "../src/server/ai/usage-sink";
import { requestMediaSrc } from "../src/lib/request/request-media";

async function main() {
  const facts = Object.entries({
    productType:"Kraft kutu", dimensions:"20 × 15 × 8 cm", material:"Kraft", boxPrintCoverage:"Tek renk",
    budget:"480.000 TL", city:"İstanbul", notes:"Gizli", brand:"user@example.org", model:"0532 123 45 67",
    color:"Fark etmez", constructor:"geçersiz",
  }).map(([key,displayValue])=>({key,displayValue}));
  assert.deepEqual(visualFacts(facts),facts.slice(0,4));
  const prompt=illustrationPrompt(facts);
  assert.ok(prompt?.includes("Kraft kutu") && prompt.includes("20 × 15 × 8 cm"));
  assert.equal(illustrationPrompt(facts.slice(1)),null);
  assert.match(imageLimit(false,0,0,0)!, /Profesyonel/);
  assert.match(imageLimit(false,0,2,99)!, /Profesyonel/);
  assert.ok(imageLimit(false,1,1,1));
  assert.ok(imageLimit(false,0,3,3));
  assert.equal(imageLimit(true,3,11,99),null);
  assert.ok(imageLimit(true,4,4,4));
  assert.ok(imageLimit(true,0,12,12));
  assert.ok(imageLimit(true,0,0,100));
  const coverImageUrl=requestMediaSrc("request1","media1");
  assert.equal(resolveRequestCardMedia({coverImageUrl}).kind,"cover");
  assert.notEqual(resolveRequestCardMedia({coverImageUrl:null}).kind,"cover");
  const usage:AiUsageEvent[]=[];
  setAiUsageSink(e=>usage.push(e));
  const result=await renderIllustration(prompt!,"fixture",async(url,options)=>{
    assert.equal(url,"https://api.openai.com/v1/images/generations");
    const body=JSON.parse(String(options?.body));
    assert.equal(body.n,1);
    assert.equal(body.quality,"low");
    assert.equal(body.prompt,prompt);
    return Response.json({data:[{b64_json:"/9j/2Q=="}],usage:{input_tokens:22,output_tokens:45}});
  });
  assert.equal(result.length,4);
  assert.equal(usage[0].outputTokens,45);
  assert.equal(usage[0].ok,true);
  await assert.rejects(renderIllustration(prompt!,"fixture",async()=>new Response(null,{status:503})));
  await assert.rejects(renderIllustration(prompt!,"fixture",async()=>Response.json({data:[]})));
  assert.equal(usage[1].ok,false);
  assert.equal(usage[2].ok,false);
  setAiUsageSink(null);
  console.log("PASS request illustration, privacy, limits, cover, provider and errors");
}
void main();
