import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { assertRateLimitAsync } from "@/lib/observability/rate-limit";
import { illustrationPrompt, imageLimit } from "@/lib/request/illustration";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";
import { renderIllustration } from "@/server/ai/request-illustration";

export const maxDuration = 110;
const error = (status:number,message:string)=>Response.json({message},{status});
const unavailable = "Maira şu anda görsel hazırlayamıyor. Fotoğraf yükleyebilir veya görselsiz devam edebilirsiniz.";

export async function POST(req:Request) {
  if(req.headers.get("origin")!==new URL(req.url).origin || req.headers.get("content-type")!=="application/json") return error(403,unavailable);
  if(Number(req.headers.get("content-length"))>12000) return error(413,unavailable);
  const user=await requireUser().catch(()=>null);
  if(!user) return error(401,"Görsel oluşturmak için önce giriş yapın.");
  try { await assertUserCanAct(user.id); } catch { return error(403,unavailable); }
  try { await assertRateLimitAsync({key:"illustration:"+user.id,limit:5,windowMs:60000}); }
  catch { return error(429,"Biraz bekleyip tekrar deneyin."); }
  const body=await req.json().catch(()=>null);
  const prompt=illustrationPrompt(body?.facts);
  if(!prompt || typeof body?.draft!=="string" || !/^[a-f0-9-]{36}$/.test(body.draft)) return error(400,"Önce ürün bilgilerini tamamlayın.");
  const config=resolveEngineConfig();
  if(!config.enabled || !config.apiKey || process.env.TALEPO_IMAGES_DISABLED==="true" ||
    (config.baseUrl && config.baseUrl.replace(/\/+$/,"")!=="https://api.openai.com/v1")) return error(503,unavailable);
  const feature="illustration:"+body.draft;
  const id=randomUUID();
  try {
    const pro=(await resolveEntitlements(user.id)).effectivePlanTier==="PROFESSIONAL";
    // Reserve before contacting the provider, across all application instances.
    const result=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(48771031)`;
      const since=new Date(Math.floor((Date.now()+10800000)/86400000)*86400000-10800000);
      const where={feature:{startsWith:"illustration:"},createdAt:{gte:since}};
      const total=await tx.aiUsage.count({where});
      const today=await tx.aiUsage.count({where:{...where,userId:user.id}});
      const count=await tx.aiUsage.count({where:{userId:user.id,feature}});
      const limit=imageLimit(pro,count,today,total);
      if(!limit) await tx.aiUsage.create({data:{id,userId:user.id,feature}});
      return {limit,remaining:Math.min((pro?4:1)-count-1,(pro?12:3)-today-1,99-total)};
    });
    if(result.limit) return error(429,result.limit);
    const bytes=await renderIllustration(prompt,config.apiKey);
    return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Remaining":String(result.remaining)}});
  } catch {
    await prisma.aiUsage.deleteMany({where:{id,userId:user.id,feature}}).catch(()=>{});
    return error(503,unavailable);
  }
}
