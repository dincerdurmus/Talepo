import "server-only";

import { prisma } from "@/lib/prisma";
import { cleanBrandList, PRODUCT_GUIDE_VERSION } from "@/lib/request-composer/v2/product-guide";
import { guideBrandKey, setGuideBrands, type GuideBrand } from "@/lib/request-understanding/guide-brands";

const CACHE_MS = 10 * 60_000;
let loadedAt = 0;
let loading: Promise<GuideBrand[]> | null = null;

/**
 * REHBER MARKALARI (kurucu, 2026-12-03: "insan oraya yazdığı zaman marka olarak
 * bilelim"). Ürün rehberlerinde sayılan markalar, sayıldıkları köklerle
 * birlikte okunur ve marka tanıma listesine yüklenir (guide-brands.ts). Aynı
 * adın en çok sayılan yazımı kullanılır. On dakika saklanır; hata olursa eski
 * liste kalır. Kişiye ait hiçbir şey okunmaz: tablo yalnız ürün adı, kök ve
 * rehber taşır.
 */
export async function loadGuideBrands(force = false): Promise<GuideBrand[]> {
  if (!force && Date.now() - loadedAt < CACHE_MS && loading) return loading;
  loading = prisma.$queryRaw<Array<{ name: string; categoryId: string; n: bigint | number }>>`
    SELECT b AS "name", g."categoryId" AS "categoryId", count(*) AS "n"
    FROM "ProductGuide" g, jsonb_array_elements_text(g."guide"->'brands') AS b
    WHERE g."version" = ${PRODUCT_GUIDE_VERSION}
    GROUP BY b, g."categoryId"
    LIMIT 20000`
    .then((rows) => {
      const byKey = new Map<string, { spellings: Map<string, number>; roots: Set<string> }>();
      for (const row of rows) {
        /* Seçenek süzgecinin attığı ad (mağaza, site, "ithalatçı") tanıma listesine de girmez. */
        const key = cleanBrandList([row.name]).length === 1 ? guideBrandKey(row.name) : "";
        if (!key) continue;
        const entry = byKey.get(key) ?? { spellings: new Map<string, number>(), roots: new Set<string>() };
        entry.spellings.set(row.name, (entry.spellings.get(row.name) ?? 0) + Number(row.n));
        entry.roots.add(row.categoryId);
        byKey.set(key, entry);
      }
      const brands: GuideBrand[] = [...byKey.values()].map((entry) => ({
        name: [...entry.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr"))[0]![0],
        roots: [...entry.roots].sort(),
      }));
      setGuideBrands(brands);
      loadedAt = Date.now();
      return brands;
    })
    .catch(() => {
      loadedAt = 0;
      return [];
    });
  return loading;
}
