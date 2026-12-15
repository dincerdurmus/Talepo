import {detailKeys,detailFit,releaseTime,type Details} from "@/lib/inventory/stock-details";
import {applyCanonicalBillingEvent} from "@/server/billing/apply-billing-event";
import {stockTestEnabled,hasStockAccess} from "@/server/billing/stock-access";
import {createOffer} from "@/server/offer/offer-service";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { parseDiscoveryProjection } from "@/lib/discovery";
import { evaluateInventoryRequestCompatibility, readInventoryProjection } from "@/lib/inventory";
import { COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import { resolveWorkspaceEffectivePlan } from "@/lib/membership/workspace-effective-plan";
import { resolveStoredPlanTier } from "@/lib/membership/plan-tier-utils";
import { isHiddenInventoryAddonActive } from "@/lib/membership/company-addon-policy";
import { getTaxonomyNode } from "@/lib/taxonomy";
import { prisma } from "@/lib/prisma";
import { REVIEW_HOLD_GUARD } from "@/lib/request/review-hold";
import { publicRequestWhere } from "@/server/request/public-visibility";

const requestFields = {
  publishedAt:true,expiresAt:true,deadlineAt:true,budgetMax:true,currency:true,fieldValues:{where:{field:{key:{in:["quantity","quantityUnit",...detailKeys]}}},select:{textValue:true,numberValue:true,field:{select:{key:true}}}},
  id: true, createdById: true, companyId: true, discoveryProjection: true,
  offers: { where: { status: { not: "DRAFT" } }, select: { companyId: true } },
} satisfies Prisma.RequestSelect;
const companyFields = {
  id: true, planTier: true, planExpiresAt: true,
  addonEntitlement: true,
  members: {
    where: { status: "ACTIVE", user: { status: "ACTIVE", deletedAt: null } },
    select: { role: true, userId: true, user: { select: { planTier: true, planExpiresAt: true } } },
  },
} satisfies Prisma.CompanySelect;
type Company = Prisma.CompanyGetPayload<{select: typeof companyFields}>;
type Demand = Prisma.RequestGetPayload<{select: typeof requestFields}>;
const stockFields = {
  id:true, unit:true, attributes: true, quantity: true, companyId: true, company: { select: companyFields },
} satisfies Prisma.CompanyInventoryItemSelect;
type Stock = Prisma.CompanyInventoryItemGetPayload<{select: typeof stockFields}>;

export function inventoryCompanyWhere(now = new Date()): Prisma.CompanyWhereInput {
  return { deletedAt: null, status: "ACTIVE", addonEntitlement: {
    hiddenInventoryEnabled: true, OR: [{ hiddenInventoryExpiresAt: null }, { hiddenInventoryExpiresAt: { gt: now } }],
  }};
}

export function eligibleCompany(company: Company, now = new Date()) {
  const owner = company.members.find(m => m.role === "OWNER")?.user;
  const addon = company.addonEntitlement;
  return isHiddenInventoryAddonActive({ enabled: !!addon?.hiddenInventoryEnabled, expiresAt: addon?.hiddenInventoryExpiresAt, now }) &&
    resolveWorkspaceEffectivePlan({
      companyStoredPlanTier: resolveStoredPlanTier(company.planTier), companyExpiresAt: company.planExpiresAt,
      ownerStoredPlanTier: owner ? resolveStoredPlanTier(owner.planTier) : null, ownerExpiresAt: owner?.planExpiresAt, now,
    }).effectivePlanTier === "PROFESSIONAL";
}

export async function eligibleInventoryCompanyIds(excludeUser: string, companyId?: string) {
  const companies = await prisma.company.findMany({
    where: { ...inventoryCompanyWhere(), ...(companyId ? {id: companyId} : {}),
      members: { none: { userId: excludeUser, status: "ACTIVE" } }, inventoryItems: {some:{isActive:true, quantity:{gt:0}}} },
    select: companyFields, orderBy: {id:"asc"}, take: companyId ? 1 : 400,
  });
  return companies.filter(c => eligibleCompany(c)).map(c => c.id);
}

function openRequests(): Prisma.RequestWhereInput {
  return { ...publicRequestWhere(), ...REVIEW_HOLD_GUARD, createdBy: {status:"ACTIVE",deletedAt:null},
    OR: [{deadlineAt:null},{deadlineAt:{gt:new Date()}}] };
}

export function stockSignal(demand: Omit<Demand,"publishedAt"|"expiresAt"|"deadlineAt"|"budgetMax"|"currency"|"fieldValues">, item: Omit<Stock,"unit">) {
  const { company } = item;
  if (item.quantity < 1 || !eligibleCompany(company) || demand.companyId === company.id ||
      company.members.some(m => m.userId === demand.createdById) ||
      demand.offers.some(o => o.companyId === company.id)) return null;
  const request = parseDiscoveryProjection(demand.discoveryProjection);
  const product = readInventoryProjection(item.attributes);
  if (!request?.primaryLeafId || !product || product.semanticSubject === "UNKNOWN" ||
      request.primaryLeafId !== product.primaryLeafId || !request.categoryId || request.categoryId !== product.categoryId) return null;
  const details=(item.attributes as {stockDetails?:Details}).stockDetails??{};
  const match = evaluateInventoryRequestCompatibility(request, {...product,attributes:{...product.attributes,...details}});
  if (!match.compatible || match.hardRejectReasons.length || match.missingSignals.length ||
      !["EXACT","STRONG"].includes(match.level ?? "") || match.path === "LEGACY_FALLBACK") return null;
  const brand = request.entityRefs?.brand || request.attributes.brand;
  const model = request.entityRefs?.model || request.attributes.model;
  if ((model && !match.matchReasons.includes("ENTITY_MODEL_MATCH")) ||
      (brand && !match.matchReasons.includes("ENTITY_BRAND_MATCH"))) return null;
  if (["PART","ACCESSORY","CONSUMABLE"].includes(product.semanticSubject) &&
    (!request.attributes.part || request.attributes.part.toLocaleLowerCase("tr-TR") !== product.attributes.part?.toLocaleLowerCase("tr-TR"))) return null;
  const qty = Number(request.attributes.quantity);
  if (qty > item.quantity) return null;
  const options = item.attributes as Record<string, unknown>;
  const writers = company.members.filter(m => COMPANY_STORED_WRITE_ROLES.some(r => r === m.role));
  const writer = writers.find(m => m.userId === options.stockAuthor) ?? writers.find(m => m.role === "OWNER");
  if (!writer) return null;
  // Only echo the buyer's own words. Never send an inventory row, supplier ID or price.
  const productName = getTaxonomyNode(product.primaryLeafId!)?.canonicalName || request.attributes.productType;
  const label = [brand,model,productName].filter(Boolean).join(" ");
  return { seller: writer.userId, label: options.stockPreview === true && label ? label : null };
}

async function* stockPages(demand: Demand, previewOnly = false) {
  const leaf = parseDiscoveryProjection(demand.discoveryProjection)?.primaryLeafId;
  if (!leaf) return;
  let cursor = "";
  while (true) {
    const items: Stock[] = await prisma.companyInventoryItem.findMany({
      where: {
        id: { gt: cursor }, isActive: true, quantity: { gt: 0 }, company: inventoryCompanyWhere(),
        attributes: { path: ["__discoveryProjection","primaryLeafId"], equals: leaf },
        ...(previewOnly ? { AND: [{ attributes: { path: ["stockPreview"], equals: true } }] } : {}),
      },
      select: stockFields, orderBy: { id: "asc" }, take: 100,
    });
    if (!items.length) return;
    yield items;
    if (items.length < 100) return;
    cursor = items[items.length-1].id;
  }
}

type Candidate={freeAt:number;ends:number;fit:NonNullable<ReturnType<typeof detailFit>>;label:string;id:string;companyId:string;seller:string;days:number;quantity:number;total:number;near:boolean;photo:string|null};
export function stockQuote(d:Demand,i:Stock):Candidate|null{
  const signal=stockSignal(d,i);
  const a=i.attributes as {autoTerms?:{days:number;cents:number;author:string;since:number};stockDetails?:Details;stockPhoto?:string};
  const terms=a?.autoTerms;
  if(!signal?.label||!terms||terms.author!==signal.seller||d.currency!=="TRY"||i.unit!=="adet")return null;
  const field=(key:string)=>d.fieldValues.find(v=>v.field.key===key);
  const value=field("quantity");
  const unit=field("quantityUnit")?.textValue?.trim().toLowerCase();
  const raw=String(value?.textValue||value?.numberValue||"").trim();
  const quantity=Number(/^(\d+)\s*(?:adet|tane)?$/i.exec(raw)?.[1]);
  const budget=Math.round(Number(d.budgetMax)*100);
  const total=quantity*terms.cents;
  if((unit&&!["adet","tane"].includes(unit))||!Number.isSafeInteger(quantity)||quantity<1||quantity>i.quantity||
    !Number.isSafeInteger(total)||total<=0||!Number.isSafeInteger(budget)||budget<=0||BigInt(total)*BigInt(10)>BigInt(budget)*BigInt(11)||
    !Number.isInteger(terms.days)||terms.days<1||terms.days>365)return null;
  if(!d.publishedAt||!Number.isSafeInteger(terms.since)||terms.since<=0)return null;
  const request=parseDiscoveryProjection(d.discoveryProjection);
  if(!request)return null;
  const wanted:Details={};
  for(const key of detailKeys){
    const row=field(key);
    const v=row?.textValue || row?.numberValue?.toString() || request.attributes[key];
    if(v)wanted[key]=String(v);
  }
  const fit=detailFit(wanted,a.stockDetails??{},!!(request.entityRefs?.brand||request.attributes.brand),!!(request.entityRefs?.model||request.attributes.model));
  if(!fit)return null;
  const freeAt=releaseTime(d.publishedAt.getTime(),terms.since);
  const ends=Math.min(d.deadlineAt?.getTime()??Infinity,d.expiresAt?.getTime()??Infinity);
  return {freeAt,ends,fit,label:signal.label,id:i.id,companyId:i.companyId,seller:signal.seller,days:terms.days,quantity,total,near:total>budget,photo:a.stockPhoto??null};
}

async function candidates(requestId:string,userId:string){
  const demand=await prisma.request.findFirst({where:{...openRequests(),id:requestId,createdById:userId},select:requestFields});
  const best=new Map<string,Candidate>();
  if(demand)for await(const items of stockPages(demand,true)){
    for(const item of items){
      const c=stockQuote(demand,item);
      if(!c)continue;
      const prior=best.get(c.companyId);
      if(!prior||c.freeAt<prior.freeAt||(c.freeAt===prior.freeAt&&c.total<prior.total))best.set(c.companyId,c);
    }
  }
  return [...best.values()];
}

// The only data crossing the locked server component boundary is aggregate counts.
export async function stockSummary(requestId:string,userId:string){
  const items=await candidates(requestId,userId);
  if(!items.length)return null;
  const near=items.filter(c=>c.near).length;
  const first=items.reduce((a,b)=>a.freeAt<b.freeAt?a:b);
  const best=items.reduce((a,b)=>a.fit.percent>b.fit.percent?a:b);
  return {near,within:items.length-near,enabled:stockTestEnabled(),paid:await hasStockAccess(userId,requestId),
    freeAt:first.freeAt,freeCount:items.filter(i=>i.freeAt<i.ends).length,
    percent:best.fit.percent,matched:best.fit.verified.length,missing:best.fit.unknown.length};
}

export async function openStockOffers(requestId:string,buyer:string,mode:"scheduled"|"instant"="scheduled"){
  if(mode==="instant"&&!stockTestEnabled())throw Error("Disabled");
  const paid=await hasStockAccess(buyer,requestId);
  const items=await candidates(requestId,buyer);
  let created=0;
  for(const c of items){
    const charge=!paid && c.freeAt>Date.now();
    if(charge&&mode==="scheduled")continue;
    const missing=c.fit.unknown.length?" Bilgisi eksik olanlar: "+c.fit.unknown.join(", ")+".":"";
    try{
      await createOffer(c.seller,{requestId,description:`Gizli Envanter · %${c.fit.percent} uyum. Toplam ${c.quantity} adet. Uyuşan bilgiler: ${c.fit.verified.join(", ")}.${missing}`,
        amount:c.total/100,deliveryDays:c.days,title:c.label.slice(0,120)},{
        companyId:c.companyId,
        async verify(tx){
          await tx.$queryRaw`SELECT id FROM "Request" WHERE id=${requestId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "CompanyInventoryItem" WHERE id=${c.id} FOR UPDATE`;
          const d=await tx.request.findFirst({where:{...openRequests(),id:requestId,createdById:buyer},select:requestFields});
          const i=await tx.companyInventoryItem.findFirst({where:{id:c.id,isActive:true,company:inventoryCompanyWhere()},select:stockFields});
          if(!d||!i||JSON.stringify(stockQuote(d,i))!==JSON.stringify(c))throw Error("Stock changed");
        },
        async attach(tx,offerId){
          if(charge && c.freeAt>Date.now())await applyCanonicalBillingEvent({eventType:"STOCK_ACCESS_TEST",tx,buyer,requestId});
          if(c.photo)await tx.offerMedia.create({data:{offerId,storageKey:c.photo,mimeType:"image/webp",
            byteLength:Buffer.from(c.photo.split(",")[1],"base64").length}});
          await tx.notification.create({data:{userId:c.seller,companyId:c.companyId,requestId,offerId,type:"GENERAL",
            title:"Otomatik teklifin gönderildi",message:"Teklifini ve pazarlık durumunu Tekliflerim bölümünden takip edebilirsin.",actionUrl:"/panel/teklifler"}});
        }
      });
      created++;
    }catch(error){
      console.warn("stock.offer.skipped",error instanceof Error?error.name:"unknown");
    }
  }
  return created;
}

function notice(demand: Demand, userId: string, companyId?: string): Prisma.NotificationCreateManyInput {
  const seller = Boolean(companyId);
  const id = createHash("sha256").update(JSON.stringify(["stock-v1",userId,demand.id,companyId])).digest("hex");
  return {
    id, userId, requestId:demand.id, companyId, type:"GENERAL",
    title: seller ? "Stoklarına uygun bir talep var" : "Talebine uygun bir ürün bulundu",
    message: seller ? "Gizli Envanter’deki ürünlerinden biri eşleşti. Talebi inceleyip teklif verebilirsin."
      : "Talebinle eşleşen stokları ve ücretsiz teklif zamanını talep detayında görebilirsin.",
    actionUrl: seller ? `/panel/talepler/${demand.id}` : `/panel/taleplerim/${demand.id}`,
  };
}

// One in-app notice per recipient and request. Retries use the same primary key.
async function deliver(demands: Demand[], items: Stock[]) {
  const notices = new Map<string, Prisma.NotificationCreateManyInput>();
  const key = (requestId: string, userId: string) => JSON.stringify([requestId,userId]);
  for (const demand of demands) {
    for (const item of items) {
      const signal = stockSignal(demand,item);
      if (!signal) continue;
      const quote=signal.label?stockQuote(demand,item):null;
      if(signal.label && !quote)continue;
      const sellerNotice=notice(demand,signal.seller,item.companyId);
      if(quote)sellerNotice.message=`Gizli Envanter · %${quote.fit.percent} uyum. Otomatik teklif, anında erişimle veya 24 saat sonra koşullar uygunsa gönderilir.`;
      notices.set(key(demand.id,signal.seller),sellerNotice);
      if (quote) notices.set(key(demand.id,demand.createdById),notice(demand,demand.createdById));
    }
  }
  if (!notices.size) return false;
  // Reuse unread distribution notices instead of adding another alert.
  const prior = await prisma.notification.findMany({
    where: { requestId: { in: demands.map(d=>d.id) }, type:"NEW_REQUEST_MATCH",
      OR: [{status:"UNREAD"},{title:"Stoklarına uygun bir talep var"}],
      userId: {in:[...new Set([...notices.values()].map(n=>n.userId))]} },
    select: {id:true,userId:true,requestId:true,companyId:true},
  });
  const reuse = new Map<string,string[]>();
  for (const row of prior) {
    if (!row.requestId) continue;
    const k = key(row.requestId,row.userId);
    const current = notices.get(k);
    if (current?.companyId && current.companyId === row.companyId) {
      notices.delete(k);
      const message=String(current.message);
      reuse.set(message,[...(reuse.get(message)??[]),row.id]);
    }
  }
  for(const [message,ids] of reuse)await prisma.notification.updateMany({
    where: {id:{in:ids},status:"UNREAD"},
    data: {title:"Stoklarına uygun bir talep var",message},
  });
  if (notices.size) await prisma.notification.createMany({data:[...notices.values()],skipDuplicates:true});
  return true;
}

export async function onPublishedDemand(id: string) {
  const demand = await prisma.request.findFirst({where:{...openRequests(),id},select:requestFields});
  if (!demand) return false;
  let reached = false;
  for await (const items of stockPages(demand)) {
    if (await deliver([demand],items)) reached = true;
  }
  return reached;
}

export async function onStockSaved(companyId: string, ids: string[]) {
  for (let start=0; start<ids.length; start+=50) {
    const items = await prisma.companyInventoryItem.findMany({
      where: {companyId,id:{in:ids.slice(start,start+50)},isActive:true,quantity:{gt:0},company:inventoryCompanyWhere()},
      select:stockFields,
    });
    const leaves = [...new Set(items.map(i=>readInventoryProjection(i.attributes)?.primaryLeafId).filter((v):v is string=>!!v))];
    if (!leaves.length) continue;
    let cursor = "";
    while (true) {
      const requests: Demand[] = await prisma.request.findMany({
        where: { id:{gt:cursor}, AND:[openRequests(),{OR:leaves.map(leaf=>({
          discoveryProjection:{path:["primaryLeafId"],equals:leaf},
        }))}] },
        select:requestFields,orderBy:{id:"asc"},take:100,
      });
      await deliver(requests,items);
      if (requests.length < 100) break;
      cursor = requests[requests.length-1].id;
    }
  }
}

// The scheduler and a buyer returning to the page use the same transaction and duplicate checks.
export async function deliverDueStock(){
  let cursor="",sent=0,checked=0;
  while(true){
    const rows:{id:string;createdById:string}[]=await prisma.request.findMany({
      where:{...openRequests(),id:{gt:cursor},publishedAt:{not:null},budgetMax:{gt:0},currency:"TRY",
        fieldValues:{some:{field:{key:"quantity"}}}},
      orderBy:{id:"asc"},take:50,select:{id:true,createdById:true}
    });
    for(const row of rows){
      checked++;
      sent+=await openStockOffers(row.id,row.createdById);
    }
    if(rows.length<50)return {checked,sent};
    cursor=rows[rows.length-1].id;
  }
}
