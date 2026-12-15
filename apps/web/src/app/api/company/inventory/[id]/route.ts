import { listingFields } from "@/server/monetization/stock-listing";
import type { Prisma } from "@/generated/prisma/client";
import { onStockSaved } from "@/server/monetization/stock-signals";
import { buildInventoryAttributesForWrite } from "@/server/monetization/inventory-projection";
import { NextResponse } from "next/server";

import { hasHiddenInventoryAccess } from "@/lib/membership/hidden-inventory-access";
import {
  assertCompanyMembership,
  getCompanyWorkspace,
} from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";

type Params = { params: Promise<{ id: string }> };

export function DELETE(request: Request, context: Params) {
  return changeStock(request, context, "remove");
}
export function PATCH(request: Request, context: Params) {
  return changeStock(request, context, "visibility");
}
async function changeStock(request: Request, { params }: Params, action: "remove" | "visibility") {
  try {
    const user = await requireUser();
    const { id } = await params;
    const workspace = await getCompanyWorkspace(user.id);

    if (
      !workspace ||
      !hasHiddenInventoryAccess({
        effectivePlanTier: workspace.planTier,
        subjectType: "company",
        features: workspace.features,
      })
    ) {
      return NextResponse.json(
        { ok: false, message: "Bu işlem için yetkiniz yok." },
        { status: 403 },
      );
    }

    const membership = await assertCompanyMembership(user.id, workspace.companyId);
    if (!membership || membership.role === "VIEWER") {
      return NextResponse.json(
        { ok: false, message: "Envanteri düzenleme yetkiniz yok." },
        { status: 403 },
      );
    }

    const existing = await prisma.companyInventoryItem.findFirst({
      where: { id, companyId: workspace.companyId, isActive: true },
    });

    if (!existing) {
      return NextResponse.json(
        { ok: false, message: "Kayıt bulunamadı." },
        { status: 404 },
      );
    }

    const where = {id, companyId: workspace.companyId, isActive: true, updatedAt: existing.updatedAt};
    const body=action==="visibility"?await request.json():{};
    const preview=body.autoOffer===true;
    let data: Prisma.CompanyInventoryItemUpdateManyMutationInput={isActive:false};
    if(action==="visibility"){
      if(typeof body.autoOffer!=="boolean" || body.version!==existing.updatedAt.toISOString())
        return NextResponse.json({ok:false,message:"Kayıt değişti. Sayfayı yenile."},{status:409});
      const {attributes}=buildInventoryAttributesForWrite(existing,existing.attributes);
      const listing=await listingFields(body,user.id,attributes.stockPhoto,attributes.autoTerms,attributes.stockDetails).catch(()=>null);
      if(!listing) return NextResponse.json({ok:false,message:"Fotoğrafı, fiyatı ve teslim süresini kontrol et."},{status:400});
      data={attributes:{...attributes,...listing,stockPreview:preview,stockAuthor:user.id} as Prisma.InputJsonValue};
    }
    const updated = await prisma.companyInventoryItem.updateMany({where,data});
    if (!updated.count) return NextResponse.json({ok:false,message:"Stok değişti. Sayfayı yenile."},{status:409});
    const scanned = !preview || await onStockSaved(workspace.companyId,[id]).then(()=>true).catch(()=>false);
    return NextResponse.json({ok:true,scanned,item:await prisma.companyInventoryItem.findFirst({where:{id,companyId:workspace.companyId}})});
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    return NextResponse.json(
      { ok: false, message: "Stok güncellenemedi." },
      { status: 500 },
    );
  }
}
