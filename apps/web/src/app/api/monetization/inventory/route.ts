import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { onStockSaved } from "@/server/monetization/stock-signals";
import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { requireCompanyFeature } from "@/lib/membership/require-company-feature";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import {
  importInventoryRows,
  parseInventoryCsv,
} from "@/server/monetization/inventory-import";
import { matchRequestToInventory } from "@/server/monetization/inventory-matching";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    await assertSelectedCompanyWriteAccess(user.id);
    const body = (await request.json()) as {
      action?: string;
      csv?: string;
      stockPreview?: boolean;
      requestId?: string;
    };

    if (body.action === "import") {
      const ctx = await requireCompanyFeature(user.id, "inventory_import");
      if (!body.csv?.trim()) {
        return NextResponse.json({ ok: false, message: "CSV içeriği zorunlu." }, { status: 400 });
      }
      const rows = parseInventoryCsv(body.csv);
      await requireCompanyFeature(user.id, "hidden_inventory");
      const ids:string[]=[];
      const result = await importInventoryRows(ctx.companyId, rows,{author:user.id,ids,preview:body.stockPreview===true});
      const scanned = await onStockSaved(ctx.companyId,ids).then(()=>true).catch(()=>false);
      return NextResponse.json({ ok: true, result, scanned });
    }

    if (body.action === "match" && body.requestId) {
      const ctx = await requireCompanyFeature(user.id, "hidden_inventory");
      const matches = await matchRequestToInventory(body.requestId, ctx.companyId);
      return NextResponse.json({ ok: true, matches });
    }

    return NextResponse.json({ ok: false, message: "Geçersiz işlem." }, { status: 400 });
  } catch (error) {
    const ent = entitlementErrorResponse(error);
    if (ent) return ent;
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    return NextResponse.json({ ok: false, message: "Envanter işlemi başarısız." }, { status: 500 });
  }
}
