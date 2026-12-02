import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { displayRequestFieldValue } from "@/lib/field-display";
import { splitEditorialRequestDescription } from "@/lib/panel/editorial-request-description";
import { requireEntitledFeature } from "@/lib/membership/require-entitled-feature";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { prisma } from "@/lib/prisma";
import { AI_MONTHLY_QUOTA, aiQuotaRemaining, recordAiUse } from "@/server/ai/ai-quota";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { writeOfferDraftWith } from "@/server/ai/offer-draft-core";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Firmaya gösterilmeyen ya da taslağa girmemesi gereken alanlar (bütçe fiyat ima eder). */
const HIDDEN_FIELDS = /^(?:budget|budgetMin|budgetMax|title|city|district|quantity|contact.*)$/u;

/**
 * YAPAY ZEKÂ İLE TEKLİF TASLAĞI (kurucu, 2026-12-03). Firma "Taslak yaz"
 * düğmesine basınca çağrılır. Talep sunucuda, firmanın görebildiği koşulla
 * okunur (istemcinin gönderdiği metne güvenilmez); Pro yetkisi, ayda 300
 * kullanım ve dakikalık sınır uygulanır. Kullanım yalnız taslak yazılınca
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
    await requireEntitledFeature(user.id, "ai_offer_assistant");
    assertRateLimit({ key: `offer-draft:${user.id}`, limit: 20, windowMs: 60_000 });

    const body = (await request.json().catch(() => ({}))) as { requestId?: unknown };
    const requestId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    if (!requestId || requestId.length > 64) return reply({ ok: false, message: "Talep seçilmedi." }, 400);

    const found = await prisma.request.findFirst({
      where: {
        id: requestId,
        deletedAt: null,
        isModerationHidden: false,
        categoryPausedAt: null,
        category: { isActive: true },
        AND: [publicRequestExpiryFilter()],
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"] },
      },
      select: {
        id: true,
        createdById: true,
        title: true,
        description: true,
        rawInput: true,
        city: true,
        district: true,
        category: { select: { name: true } },
        fieldValues: {
          orderBy: { field: { sortOrder: "asc" } },
          select: {
            textValue: true,
            numberValue: true,
            booleanValue: true,
            dateValue: true,
            jsonValue: true,
            field: { select: { key: true, label: true, options: true } },
          },
        },
      },
    });
    if (!found) return reply({ ok: false, message: "Talep bulunamadı ya da artık açık değil." }, 404);
    if (found.createdById === user.id) {
      return reply({ ok: false, message: "Kendi talebinize teklif taslağı yazılamaz." }, 400);
    }

    const remaining = await aiQuotaRemaining(user.id);
    if (remaining <= 0) {
      return reply({ ok: false, remaining: 0, message: `Bu ayki ${AI_MONTHLY_QUOTA} yapay zekâ kullanım hakkınız doldu. Teklifinizi elle yazabilirsiniz.` }, 429);
    }

    const quantity = found.fieldValues.find((value) => value.field.key === "quantity");
    const draft = await writeOfferDraftWith(resolveEngineConfig(), {
      title: found.title,
      text: found.rawInput?.trim() || found.description,
      categoryName: found.category.name,
      place: [found.district, found.city].filter(Boolean).join(", ") || null,
      quantity: quantity ? displayRequestFieldValue(quantity) : null,
      expectations: splitEditorialRequestDescription(found.description).expectations,
      fields: found.fieldValues
        .filter((value) => !HIDDEN_FIELDS.test(value.field.key))
        .map((value) => ({ label: value.field.label, value: displayRequestFieldValue(value) }))
        .filter((field) => field.value.trim()),
    });
    await recordAiUse(user.id, "offer_draft");
    return reply({ ok: true, draft, remaining: remaining - 1 });
  } catch (error) {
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
