import {NextResponse} from "next/server";
import {requireUser} from "@/server/auth/require-user";
import {requireCompanyFeature} from "@/lib/membership/require-company-feature";
import {assertSelectedCompanyWriteAccess} from "@/server/company/company-write-access";
import {stockContext,stockQuestions} from "@/server/monetization/stock-questions";
import {assertRateLimit} from "@/lib/observability/rate-limit";
import {ensureProductGuide} from "@/server/ai/product-guide";
import {isGuideableProduct} from "@/server/ai/product-guide-core";
import {containsBlockedContactInfo} from "@/lib/membership/contact-filter";

export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("content-type")!=="application/json")return new NextResponse(null,{status:403});
  const user=await requireUser().catch(()=>null);
  if(!user)return new NextResponse(null,{status:401});
  try{
    await assertSelectedCompanyWriteAccess(user.id);
    await requireCompanyFeature(user.id,"hidden_inventory");
  }catch{return new NextResponse(null,{status:403})}
  const body=await request.json().catch(()=>null);
  const name=typeof body?.name==="string"?body.name.trim():"";
  if(name.length<3||name.length>120)return new NextResponse(null,{status:400});
  try{
    assertRateLimit({key:"stock.questions:"+user.id,limit:45,windowMs:60000});
    const context=stockContext(name);
    const base=stockQuestions(context);
    if(!base.guideNeeded||body.generate!==true)return NextResponse.json(base);
    // Never send private notes, a request, contact details, price or seller metadata.
    const product=context.productType;
    if(!isGuideableProduct(product)||containsBlockedContactInfo(product)||!/^[\p{L}\p{M}\d -]+$/u.test(product)||/\d{5}|\b(tl|try|usd|eur|lira|bütçe|fiyat)\b/iu.test(product))
      return new NextResponse(null,{status:400});
    assertRateLimit({key:"stock.guide:"+user.id,limit:30,windowMs:86400000});
    const guide=await ensureProductGuide({categoryId:context.categoryId,categoryName:context.categoryName,product});
    return NextResponse.json(stockQuestions(context,guide));
  }catch{return new NextResponse(null,{status:503})}
}
