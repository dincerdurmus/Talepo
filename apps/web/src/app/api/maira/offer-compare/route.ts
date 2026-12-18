import { prisma } from "@/lib/prisma";
import { hasAppOrigin } from "@/server/auth/app-origin";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { assertRateLimitAsync } from "@/lib/observability/rate-limit";
import { DomainError } from "@/lib/observability/errors";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";
import { offerCostObservation } from "@/lib/offer/offer-cost";
import { compareFacts, compareWith, ownedComparisonWhere, parseComparison } from "@/server/maira-advisor/offer-compare";

export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
const fail = (message: string, status: number) => Response.json({ message }, { headers, status });

export async function POST(request: Request) {
  if (!hasAppOrigin(request) || request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail("İstek doğrulanamadı.",403);
  }
  try {
    const {id:userId} = await requireUser();
    await assertUserCanAct(userId);
    await assertRateLimitAsync({ key: "maira:offer-compare:" + userId, limit: 12, windowMs: 60000 });
    const raw = await request.text();
    if (raw.length > 2000) return fail("İstek çok uzun.",413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return fail("Geçersiz istek.",400); }
    const order = parseComparison(body,userId);
    if (!order) return fail("Seçtiğiniz teklifleri ve kredi onayını kontrol edin.",400);
    const row = await prisma.request.findFirst({
      where: ownedComparisonWhere(userId,order.requestId,new Date()),
      select: {
        category: {select:{slug:true}},
        fieldValues: {where: {field:{key:{in:["quantity","commonQuantity"]}}}, take:1, select:{textValue:true,numberValue:true}},
        offers: {
          where: {
            id:{in:order.offerIds},status:{in:["SUBMITTED","VIEWED"]},isModerationHidden:false,
            NOT:{submittedById:userId,companyId:null},
          },
          select: {
            id:true,amount:true,currency:true,deliveryDays:true,status:true,validUntil:true,isModerationHidden:true,
            priceObservations:offerCostObservation,
            negotiations:{ where:{status:{in:["ACCEPTED","PENDING"]}},select:{status:true},take:1 },
          },
        },
      },
    });
    const qty = row?.fieldValues[0];
    const facts = row && compareFacts(order.offerIds,row.offers,qty?.textValue || qty?.numberValue?.toString() || null,
      row.category.slug === "real-estate", new Date());
    if (!facts) return fail("Aynı talebe ait, aynı para birimindeki geçerli teklifleri seçin. Kredi kullanılmadı.",400);
    const config = await resolveEngineConfig();
    const result = await withMairaCredits(userId,"offer_compare",()=>compareWith(config,facts,fetch),()=>true,order.maxCost,order.reservation);
    return Response.json({report:result.value,remaining:result.remaining},{headers});
  } catch (err) {
    if (err instanceof AuthenticationError) return fail("Karşılaştırmak için giriş yapın.",401);
    if (err instanceof MairaCreditError) return fail(err.message,409);
    if (err instanceof DomainError) return fail(err.userMessage,err.status);
    return fail("Karşılaştırma hazırlanamadı. Kredi düşülmedi.",503);
  }
}
