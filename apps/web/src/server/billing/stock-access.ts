import {createHash} from "node:crypto";
import {isBillingMockAllowed,resolveConfiguredProviderId} from "@/lib/billing/provider";
import {prisma} from "@/lib/prisma";

export function stockTestEnabled(){
  return process.env.TALEPO_STOCK_TEST==="true" && isBillingMockAllowed() && resolveConfiguredProviderId()==="mock";
}
export function stockReceipt(userId:string,requestId:string){
  const key=createHash("sha256").update(JSON.stringify([userId,requestId])).digest("hex");
  return {provider:"mock",providerEventId:"stock49-"+key,eventType:"STOCK_ACCESS_TEST",
    subjectType:"USER" as const,subjectId:userId,status:"PROCESSED" as const};
}
export async function hasStockAccess(userId:string,requestId:string){
  if(!stockTestEnabled()) return false;
  return !!await prisma.billingEvent.findFirst({where:stockReceipt(userId,requestId),select:{id:true}});
}
