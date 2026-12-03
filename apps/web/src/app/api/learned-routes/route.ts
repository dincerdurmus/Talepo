import { NextResponse } from "next/server";

import { loadLearnedRoutes } from "@/server/request-understanding/learned-routes-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * ONAYLI ÖĞRENİLEN KALIPLAR (kurucu, 2026-12-03). Talep sayfası bunları kural
 * motoruna yükler. Yalnız admin onaylı ürün adı ve kök döner; aday, örnek
 * cümle ya da sayaç dönmez. Liste alınamazsa boş döner ve sayfa bugünkü gibi
 * çalışır.
 */
export async function GET() {
  const routes = await loadLearnedRoutes().catch(() => []);
  return NextResponse.json(
    { ok: true, routes: routes.map((route) => ({ phrase: route.phrase, categoryId: route.categoryId })) },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
