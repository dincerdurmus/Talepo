import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { assertCanAccessRequest } from "@/lib/membership/assert-entitlement";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { writeOfferDraftWith } from "@/server/ai/offer-draft-core";
import { readSupplierVisibleRequest } from "@/server/ai/request-facts";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * YAPAY ZEKÂ İLE TEKLİF TASLAĞI (kurucu, 2026-12-03). Firma "Taslak yaz"
 * düğmesine basınca çağrılır. Talep `readSupplierVisibleRequest` ile
 * sunucuda, firmanın görebildiği koşulla okunur; bütçe ve iletişim bilgisi
 * modele gitmez. Deneme hakkı veya Maira kredisi ve dakikalık sınır uygulanır. Kullanım yalnız taslak yazılınca
 * düşer. Bağlantı düşerse firma teklifini elle yazmaya devam eder.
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
    await assertUserCanAct(user.id);
    assertRateLimit({ key: `offer-draft:${user.id}`, limit: 20, windowMs: 60_000 });

    const body = (await request.json().catch(() => ({}))) as { requestId?: unknown };
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    if (!requestId || requestId.length > 64) return reply({ ok: false, message: "Talep seçilmedi." }, 400);

    const found = await readSupplierVisibleRequest(requestId);
    if (!found) return reply({ ok: false, message: "Talep bulunamadı ya da artık açık değil." }, 404);
    assertCanAccessRequest(await resolveEntitlements(user.id), { visibleToSuppliersAt: found.visibleToSuppliersAt });
    if (found.createdById === user.id) {
      return reply({ ok: false, message: "Kendi talebinize teklif taslağı yazılamaz." }, 400);
    }

    const { value: draft, remaining, trial } = await withMairaCredits(user.id, "offer_draft", async () => writeOfferDraftWith(await resolveEngineConfig(), {
      title: found.title,
      text: found.buyerSentence,
      categoryName: found.categoryName,
      place: found.place,
      quantity: found.quantity,
      expectations: found.expectations,
      fields: found.fields,
    }));
    return reply({ ok: true, draft, remaining, trial });
  } catch (error) {
    if (error instanceof MairaCreditError) return reply({ ok: false, message: error.message }, 429);
    const entitlement = entitlementErrorResponse(error);
    if (entitlement) return entitlement;
    if (error instanceof AuthenticationError) return reply({ ok: false, message: error.message }, 401);
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, message: "Çok hızlı istek gönderildi. Biraz sonra tekrar deneyin." }, 429);
    }
    if (error instanceof AiToolUnavailable || (error instanceof Error && error.message === "empty_draft")) {
      return reply({ ok: false, message: "Taslak şu an yazılamadı. Biraz sonra tekrar deneyin; teklifinizi elle de yazabilirsiniz." }, 503);
    }
    console.error("[offer-draft]", error);
    return reply({ ok: false, message: "Taslak şu an yazılamadı." }, 500);
  }
}
