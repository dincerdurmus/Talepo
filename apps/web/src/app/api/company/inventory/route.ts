import { listingFields } from "@/server/monetization/stock-listing";
import { onStockSaved } from "@/server/monetization/stock-signals";
import { NextResponse } from "next/server";

import type { Prisma } from "@/generated/prisma/client";
import { hasHiddenInventoryAccess } from "@/lib/membership/hidden-inventory-access";
import {
  assertCompanyMembership,
  getCompanyWorkspace,
} from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { buildInventoryAttributesForWrite } from "@/server/monetization/inventory-projection";

export async function GET() {
  try {
    const user = await requireUser();
    const workspace = await getCompanyWorkspace(user.id);

    if (!workspace) {
      return NextResponse.json(
        { ok: false, message: "Firma bağlamı seçili değil." },
        { status: 400 },
      );
    }

    if (
      !hasHiddenInventoryAccess({
        effectivePlanTier: workspace.planTier,
        subjectType: "company",
        features: workspace.features,
      })
    ) {
      return NextResponse.json(
        { ok: false, message: "Gizli envanter bu hesapta kapalı." },
        { status: 403 },
      );
    }

    const items = await prisma.companyInventoryItem.findMany({
      where: { companyId: workspace.companyId, isActive: true },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ ok: true, items });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    return NextResponse.json(
      { ok: false, message: "Envanter alınamadı." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const workspace = await getCompanyWorkspace(user.id);

    if (!workspace) {
      return NextResponse.json(
        { ok: false, message: "Firma bağlamı seçili değil." },
        { status: 400 },
      );
    }

    if (
      !hasHiddenInventoryAccess({
        effectivePlanTier: workspace.planTier,
        subjectType: "company",
        features: workspace.features,
      })
    ) {
      return NextResponse.json(
        { ok: false, message: "Gizli envanter bu hesapta kapalı." },
        { status: 403 },
      );
    }

    const membership = await assertCompanyMembership(user.id, workspace.companyId);
    if (!membership || ["VIEWER"].includes(membership.role)) {
      return NextResponse.json(
        { ok: false, message: "Envanter ekleme yetkiniz yok." },
        { status: 403 },
      );
    }

    const body = (await request.json()) as {
      autoOffer?: boolean;
      title?: string;
      categoryLabel?: string;
      quantity?: number;
      unit?: string;
      sku?: string;
      city?: string;
      notes?: string;
      brand?: string;
      model?: string;
    };

    const title = body.title?.trim();
    if (!title) {
      return NextResponse.json(
        { ok: false, message: "Ürün adı zorunlu." },
        { status: 400 },
      );
    }

    const quantity = Number(body.quantity ?? 1);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647) {
      return NextResponse.json(
        { ok: false, message: "Geçerli bir adet girin." },
        { status: 400 },
      );
    }

    const brand = body.brand?.trim() || null;
    const model = body.model?.trim() || null;
    const categoryLabel = body.categoryLabel?.trim() || null;
    const city = body.city?.trim() || null;
    const notes = body.notes?.trim() || null;
    const { attributes } = buildInventoryAttributesForWrite({
      name: title,
      brand,
      model,
      categoryLabel,
      city,
      notes,
      quantity: Math.floor(quantity),
      sku: body.sku?.trim() || null,
    });

    const listing=await listingFields(body,user.id).catch(()=>null);
    if(!listing) return NextResponse.json({ok:false,message:"Fotoğrafı, fiyatı ve teslim süresini kontrol et."},{status:400});
    const item = await prisma.companyInventoryItem.create({
      data: {
        companyId: workspace.companyId,
        name: title,
        title,
        brand,
        model,
        categoryLabel,
        quantity: Math.floor(quantity),
        unit: body.unit?.trim() || "adet",
        sku: body.sku?.trim() || null,
        city,
        notes,
        attributes: { ...attributes,...listing, stockAuthor:user.id, stockPreview: !!listing.autoTerms } as Prisma.InputJsonValue,
      },
    });

    const scanned = await onStockSaved(workspace.companyId,[item.id]).then(()=>true).catch(()=>false);
    return NextResponse.json({ ok: true, item: { ...item, attributes: item.attributes }, scanned });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    console.error("[inventory] create failed", error);
    return NextResponse.json(
      { ok: false, message: "Envanter eklenemedi." },
      { status: 500 },
    );
  }
}
