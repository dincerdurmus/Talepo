import { NextResponse } from "next/server";

import { getCategoryById } from "@/lib/request-category-engine";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { PRODUCT_GUIDE_CATEGORIES } from "@/lib/request-composer/v2/product-guide";
import { ensureProductGuide } from "@/server/ai/product-guide";
import { isGuideableProduct } from "@/server/ai/product-guide-core";

export const runtime = "nodejs";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * ÜRÜN REHBERİ UCU (kurucu, 2026-12-03). Talep sayfası ürün belli olunca
 * buraya sorar: ürünle satın almadan başka ne yapılabilir ve hangi özellikler
 * sorulmalı. Giriş gerekmez (talep üyelikten önce yazılır); aynı kaynaktan
 * dakikalık ve günlük sınır uygulanır. Rehber ürün başına bir kez yazılır.
 * Rehber gelmezse sayfa küratörlü listeyle devam eder; bu uç hiçbir şeyi
 * engellemez.
 */
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, code: "origin" }, 403);
    }
    assertRateLimit({ key: clientKeyFromRequest(request, "product.guide.min"), limit: 30, windowMs: 60_000 });
    /* Kaynak başına günlük sınır kötüye kullanım içindir; maliyeti sunucudaki günlük yazım tavanı sınırlar
       (product-guide.ts). 400 iken ağaçtaki 1.080 ürünün taraması tek günde bitmiyordu (2026-12-03). */
    assertRateLimit({ key: clientKeyFromRequest(request, "product.guide.day"), limit: 2_000, windowMs: 86_400_000 });
    const raw = await request.text();
    if (raw.length > 1_000) return reply({ ok: false, code: "invalid" }, 400);
    const body = JSON.parse(raw) as { categoryId?: unknown; product?: unknown };
    const categoryId = typeof body.categoryId === "string" ? body.categoryId.trim() : "";
    const product = typeof body.product === "string" ? body.product.trim() : "";
    const category = PRODUCT_GUIDE_CATEGORIES.has(categoryId) ? getCategoryById(categoryId) : null;
    if (!category || !isGuideableProduct(product)) return reply({ ok: false, code: "invalid" }, 400);
    const guide = await ensureProductGuide({ categoryId, categoryName: category.label, product });
    return reply({ ok: true, guide });
  } catch (error) {
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, code: "rate_limited" }, 429);
    }
    return reply({ ok: false, code: "unavailable" });
  }
}
