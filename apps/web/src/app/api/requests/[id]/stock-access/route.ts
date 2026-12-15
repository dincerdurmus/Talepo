import {NextResponse} from "next/server";
import {stockTestEnabled,hasStockAccess} from "@/server/billing/stock-access";
import {requireUser} from "@/server/auth/require-user";
import {openStockOffers} from "@/server/monetization/stock-signals";

export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){

  if(req.headers.get("origin")!==new URL(req.url).origin||req.headers.get("content-type")!=="application/json")
    return NextResponse.json({ok:false},{status:403});
  const user=await requireUser().catch(()=>null);
  if(!user)return NextResponse.json({ok:false},{status:401});
  const {id}=await params;
  const body=await req.json().catch(()=>null);
  if(body?.action!=="due"&&!(body?.action==="simulate49"&&stockTestEnabled())&&!(body?.action==="refresh"&&await hasStockAccess(user.id,id)))
    return NextResponse.json({ok:false},{status:400});
  const count=await openStockOffers(id,user.id,body.action==="simulate49"?"instant":"scheduled");
  return NextResponse.json({ok:count>0,count},{status:count?200:409});
}
