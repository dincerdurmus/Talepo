import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { saveServiceCategories, SERVICE_CATEGORY_LIMIT } from "@/server/profile/service-categories";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Firması olmayan hesabın hizmet kategorilerini kaydeder (kurucu,
 * 2026-12-03). Yalnız oturumdaki kişinin kendi kaydına yazar; seçim tamamen
 * yer değiştirir. Firma kategorileri bu uçtan değişmez (/api/company).
 */
export async function PUT(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, message: "İstek doğrulanamadı." }, 403);
    }
    const user = await requireUser();
    assertRateLimit({ key: `service-categories:${user.id}`, limit: 20, windowMs: 60_000 });

    const body = (await request.json().catch(() => ({}))) as { categorySlugs?: unknown };
    if (!Array.isArray(body.categorySlugs)) return reply({ ok: false, message: "Kategori listesi gelmedi." }, 400);
    const slugs = body.categorySlugs
      .filter((slug): slug is string => typeof slug === "string" && slug.length > 0 && slug.length <= 80)
      .slice(0, SERVICE_CATEGORY_LIMIT);

    const saved = await saveServiceCategories(user.id, slugs);
    return reply({ ok: true, categorySlugs: saved });
  } catch (error) {
    if (error instanceof AuthenticationError) return reply({ ok: false, message: error.message }, 401);
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, message: "Çok hızlı istek gönderildi." }, 429);
    }
    console.error("[service-categories]", error);
    return reply({ ok: false, message: "Kategoriler kaydedilemedi." }, 500);
  }
}
