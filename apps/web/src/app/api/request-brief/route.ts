import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { requireEntitledFeature } from "@/lib/membership/require-entitled-feature";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { ensureRequestBrief } from "@/server/ai/request-brief";
import { readSupplierVisibleRequest } from "@/server/ai/request-facts";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * YAPAY ZEKÂ İLE TALEP ÖZETİ (kurucu, 2026-12-03). Pro firmanın talep
 * sayfası açılınca çağrılır. Talep `readSupplierVisibleRequest` ile sunucuda,
 * firmanın görebildiği koşulla okunur; bütçe ve iletişim bilgisi modele gitmez.
 * Özet talep başına bir kez yazılır ve saklanır; firmanın aylık hakkından
 * DÜŞMEZ (bu yüzden burada kota sayımı yoktur). Alıcı kendi talebinin özetini
 * görmez. Bağlantı düşerse sayfa özetsiz çalışmaya devam eder.
 */
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, message: "İstek doğrulanamadı." }, 403);
    }
    const user = await requireUser();
    await requireEntitledFeature(user.id, "ai_offer_assistant");
    assertRateLimit({ key: `request-brief:${user.id}`, limit: 30, windowMs: 60_000 });

    const body = (await request.json().catch(() => ({}))) as { requestId?: unknown };
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    if (!requestId || requestId.length > 64) return reply({ ok: false, message: "Talep seçilmedi." }, 400);

    const found = await readSupplierVisibleRequest(requestId);
    if (!found) return reply({ ok: false, message: "Talep bulunamadı ya da artık açık değil." }, 404);
    if (found.createdById === user.id) {
      return reply({ ok: false, message: "Kendi talebinizin özeti gösterilmez." }, 400);
    }

    const brief = await ensureRequestBrief(found);
    return reply({ ok: true, brief });
  } catch (error) {
    const entitlement = entitlementErrorResponse(error);
    if (entitlement) return entitlement;
    if (error instanceof AuthenticationError) return reply({ ok: false, message: error.message }, 401);
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, message: "Çok hızlı istek gönderildi. Biraz sonra tekrar deneyin." }, 429);
    }
    if (error instanceof AiToolUnavailable || (error instanceof Error && error.message === "empty_brief")) {
      return reply({ ok: false, message: "Özet şu an hazırlanamadı." }, 503);
    }
    console.error("[request-brief]", error);
    return reply({ ok: false, message: "Özet şu an hazırlanamadı." }, 500);
  }
}
