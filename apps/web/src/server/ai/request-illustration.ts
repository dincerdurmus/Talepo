import { emitAiUsage, readOpenAiUsage } from "./usage-sink";

const model = "gpt-image-2.6-flare";
export async function renderIllustration(prompt:string, apiKey:string, send=fetch) {
  const start = Date.now();
  let ok = false;
  let usage = readOpenAiUsage(null);
  try {
    const res = await send("https://api.openai.com/v1/images/generations", {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(90000),
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+apiKey},
      body:JSON.stringify({model,prompt,n:1,size:"1024x1024",quality:"low",output_format:"jpeg"}),
    });
    if (!res.ok) throw Error("image provider");
    const body=await res.json();
    usage = readOpenAiUsage(body);
    const encoded=body.data?.[0]?.b64_json;
    if(typeof encoded!=="string" || encoded.length>10000000 || !encoded.startsWith("/9j/")) throw Error("invalid image");
    ok=true;
    return Buffer.from(encoded,"base64");
  } finally {
    emitAiUsage({feature:"request_illustration",model, ...usage, durationMs: Date.now() - start, ok});
  }
}
