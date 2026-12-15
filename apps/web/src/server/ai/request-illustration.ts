import { emitAiUsage } from "./usage-sink";

const model = "gpt-image-2.6-flare";
export async function renderIllustration(prompt:string, apiKey:string, send=fetch) {
  const start = Date.now();
  let ok=false, inputTokens=0, outputTokens=0;
  try {
    const res = await send("https://api.openai.com/v1/images/generations", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(90000),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+apiKey},
      body:JSON.stringify({model,prompt,n:1,size:"1024x1024",quality:"low",output_format:"jpeg"}),
    });
    if (!res.ok) throw Error("image provider");
    const body=await res.json();
    inputTokens=Number(body.usage?.input_tokens)||0;
    outputTokens=Number(body.usage?.output_tokens)||0;
    const encoded=body.data?.[0]?.b64_json;
    if(typeof encoded!=="string" || encoded.length>10000000 || !encoded.startsWith("/9j/")) throw Error("invalid image");
    ok=true;
    return Buffer.from(encoded,"base64");
  } finally {
    emitAiUsage({feature:"request_illustration",model,inputTokens,outputTokens,cachedTokens:0,reasoningTokens:0,durationMs:Date.now()-start,ok});
  }
}
