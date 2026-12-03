import { NextResponse } from "next/server";

import { loadGuideBrands } from "@/server/ai/guide-brands-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * REHBER MARKALARI (kurucu, 2026-12-03). Talep sayfası bu listeyi marka tanıma
 * katmanına yükler; kişi markayı kendi yazdığında tanınır. Yalnız marka adı
 * ve sayıldığı kökler döner. Liste alınamazsa boş döner ve sayfa yalnız
 * katalogla çalışır.
 */
export async function GET() {
  const brands = await loadGuideBrands().catch(() => []);
  return NextResponse.json(
    { ok: true, brands: brands.map((brand) => [brand.name, brand.roots]) },
    { headers: { "Cache-Control": "public, max-age=600" } },
  );
}
