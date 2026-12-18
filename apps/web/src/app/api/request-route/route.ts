import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { AiRouteUnavailable, aiRouteStatus, readRequestRoute, signRouteProduct, signRouteVerdict, signRouteVerdictHigh } from "@/server/request-understanding/ai-route";

export const runtime = "nodejs";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * TALEP OKUYUCU UCU (kurucu, 2026-12-02). Sayfa kurallı motor emin
 * olmadığında cümleyi buraya sorar. Giriş gerekmez (talep üyelikten önce
 * yazılır); bu yüzden aynı kaynaktan gelen istek, kişi başına dakikalık ve
 * günlük sınır ve modüldeki günlük toplam tavan birlikte uygulanır. Okuma
 * olmazsa sayfa kurallı motorla devam eder; bu uç hiçbir şeyi engellemez.
 */
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, code: "origin" }, 403);
    }
    if (!(await aiRouteStatus()).enabled) return reply({ ok: false, code: "disabled" });
    assertRateLimit({ key: clientKeyFromRequest(request, "request.route.min"), limit: 40, windowMs: 60_000 });
    assertRateLimit({ key: clientKeyFromRequest(request, "request.route.day"), limit: 600, windowMs: 86_400_000 });
    const raw = await request.text();
    if (raw.length > 4_000) return reply({ ok: false, code: "invalid" }, 400);
    const body = JSON.parse(raw) as { text?: unknown };
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 2 || text.length > 600) return reply({ ok: false, code: "invalid" }, 400);
    const verdict = await readRequestRoute(text);
    return reply({
      ok: true,
      verdict,
      signature: verdict.categoryId ? signRouteVerdict(text, verdict.categoryId) : null,
      /* Yalnız model "high" dediğinde: kural motoru emin değilken kategoriyi yapay zekâ belirler (kurucu, 2026-12-06). */
      highSignature: verdict.categoryId && verdict.confidence === "high" ? signRouteVerdictHigh(text, verdict.categoryId) : null,
      /* Öğrenme listesi için ürün adının imzası (kurucu, 2026-12-03). */
      productSignature: verdict.categoryId && verdict.product ? signRouteProduct(text, verdict.categoryId, verdict.product) : null,
    });
  } catch (error) {
    if (error instanceof AiRouteUnavailable) return reply({ ok: false, code: error.code });
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, code: "rate_limited" }, 429);
    }
    return reply({ ok: false, code: "unavailable" });
  }
}
