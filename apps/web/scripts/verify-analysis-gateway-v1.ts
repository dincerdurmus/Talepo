import assert from "node:assert/strict";
import { createEngineClient, EngineError } from "../src/server/request-understanding/engine/client";
import { parseModelJson, validateOutput, type Schema } from "../src/server/request-understanding/engine/contracts";
import schemas from "../src/server/request-understanding/engine/contracts.json";
import { browserEngineStatus, browserConnectionSuccess, browserConnectionFailure } from "../src/server/request-understanding/engine/browser-contract";

async function main() {
  let checks=0;
  const config={enabled:true,endpoint:"http://127.0.0.1:43171",token:"fixture-private-token-".repeat(3)};
  const output={question:null,reason:"Yararlı eksik konu seçilemedi."};
  const buyer={buyer_text:"Sandalye arıyorum",history:[],application_context:{}};
  const body={ok:true,output,usage:{inputTokens:1,outputTokens:2,totalTokens:3},internal:"must-not-escape"};
  const good:typeof fetch=async(url,init)=>{
    assert.equal(String(url),config.endpoint+"/v1/question");
    assert.equal(init?.redirect,"error");
    assert.equal((init?.headers as Record<string,string>).Authorization,"Bearer "+config.token);
    assert.deepEqual(JSON.parse(String(init?.body)),{buyer,control:{remaining:1}});
    return Response.json(body);
  };
  assert.deepEqual(JSON.parse(JSON.stringify(await createEngineClient(config,good).question(buyer,{remaining:1}))),{output,usage:body.usage});checks++;
  for(const status of [301,401,403,429,500,503]){
    let calls=0;
    const client=createEngineClient(config,async()=>{calls++;return new Response("private-upstream-secret",{status});});
    await assert.rejects(client.question(buyer,{}),e=>e instanceof EngineError&&!String(e).includes("private-upstream-secret")&&!String(e).includes(config.token));
    assert.equal(calls,1);checks++;
  }
  for(const endpoint of ["http://remote.example","ftp://127.0.0.1","https://user:pass@example.test","https://example.test/?token=x","https://example.test/path","https://example.test/#x"]){
    await assert.rejects(createEngineClient({...config,endpoint},async()=>{throw new Error("must-not-call");}).question(buyer,{}),e=>e instanceof EngineError&&e.code==="invalid_configuration");checks++;
  }
  const errors=[{...body,output:{question:null}},{...body,output:{...output,extra:true}},{...body,ok:false}];
  for(const data of errors){await assert.rejects(createEngineClient(config,async()=>Response.json(data)).question(buyer,{}),EngineError);checks++;}
  await assert.rejects(createEngineClient(config,async()=>new Response('{"ok":true,"ok":false}')).question(buyer,{}),EngineError);checks++;
  await assert.rejects(createEngineClient(config,async()=>new Response('x'.repeat(1_000_001))).question(buyer,{}),EngineError);checks++;
  await assert.rejects(createEngineClient({...config,enabled:false},good).question(buyer,{}),EngineError);checks++;
  await assert.rejects(createEngineClient({...config,token:""},good).question(buyer,{}),EngineError);checks++;
  const health=await createEngineClient(config,async()=>Response.json({ok:true,available:true,requestConfigured:true,imageConfigured:false,secret:"hidden"})).health();
  assert.deepEqual(health,{available:true,requestConfigured:true,imageConfigured:false});checks++;
  const connection=await createEngineClient(config,async()=>Response.json({ok:true,available:true,secret:"hidden"})).checkConnection();assert.deepEqual(connection,{ok:true,available:true});checks++;
  const image=await createEngineClient(config,async()=>Response.json({ok:true,result:{ok:false,reason:"obscene",message:"Görsel uygun değil.",internal:"hidden"}})).moderateImage("data:image/png;base64,AA==",{requestTitle:"Sandalye"});
  assert.deepEqual(image,{ok:false,reason:"obscene",message:"Görsel uygun değil."});checks++;
  for(const literal of ['{}{}','{"x":1,}','[1,]','{"x":1,"x":2}','{"x":1e999}','{"x":"unterminated}']){assert.throws(()=>parseModelJson(literal),EngineError);checks++;}
  assert.throws(()=>validateOutput({product:'x',product_understood:true,topics:[{id:'x'}]},schemas.analyze as Schema),EngineError);checks++;
  const publicStatus=browserEngineStatus({configured:true,enabled:true,requestComposerWired:true,reviewPending:true});
  assert.deepEqual(Object.keys(publicStatus),['ok','configured','enabled','requestComposerWired','reviewPending']);checks++;
  for(const data of [publicStatus,browserConnectionSuccess(),browserConnectionFailure(401),browserConnectionFailure(500)]) {assert(!JSON.stringify(data).includes(config.token));assert(!JSON.stringify(data).includes(config.endpoint));checks++;}
  console.log(JSON.stringify({ok:true,checks,paidCalls:0}));
}
void main().catch(error=>{console.error(error instanceof Error?error.message:"Gateway validation failed");process.exitCode=1;});
