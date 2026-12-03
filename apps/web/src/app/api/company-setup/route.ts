import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { canManageCompany } from "@/lib/membership/company-permissions";
import { requireEntitledFeature } from "@/lib/membership/require-entitled-feature";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { assertCompanyMembership, getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { UNRESOLVED_CATEGORY_SLUG } from "@/lib/request/raw-input";
import { AI_MONTHLY_QUOTA, aiQuotaRemaining, recordAiUse } from "@/server/ai/ai-quota";
import { COMPANY_SETUP_MIN_DESCRIPTION, writeCompanySetupWith } from "@/server/ai/company-setup-core";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * YAPAY ZEKÂ İLE FİRMA KURULUMU (kurucu, 2026-12-03). Firma sahibi ya da
 * firması olmayan Pro hesap "Tanıtımdan öner" düğmesine basınca çağrılır.
 * Yalnız KAYDEDİLMİŞ ad ile firma tanıtımı ya da Hakkımda metni okunur (istemcinin gönderdiği metne güvenilmez; telefon, e-posta,
 * vergi ve adres bilgisi okunmaz). Uç hiçbir şey kaydetmez: öneri döner, firma
 * kaydet'e basınca kategoriler ve takip kelimeleri mevcut uçlarla yazılır.
 * Pro yetkisi, firma sahipliği, aylık 300 hak ve dakikalık sınır uygulanır;
 * hak yalnız öneri yazılınca düşer.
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
    assertRateLimit({ key: `company-setup:${user.id}`, limit: 10, windowMs: 60_000 });

    /*
     * Firma çalışma alanında firmanın tanıtımı, firması olmayan hesapta
     * profildeki "Hakkımda" metni okunur (kurucu, 2026-12-03: "normal Pro
     * olup firma olmayanlarda da çıksın"). İkisi de kişinin kendi yazdığı metindir.
     */
    let ownerName = "";
    let description = "";
    const workspace = await getCompanyWorkspace(user.id);
    if (workspace) {
      const membership = await assertCompanyMembership(user.id, workspace.companyId);
      if (!membership || !canManageCompany(membership.role)) {
        return reply({ ok: false, message: "Firma kurulumunu yalnız firma sahibi yapabilir." }, 403);
      }
      const company = await prisma.company.findFirst({
        where: { id: workspace.companyId, deletedAt: null },
        select: { name: true, description: true },
      });
      ownerName = company?.name ?? "";
      description = company?.description?.trim() ?? "";
      if (!company || description.length < COMPANY_SETUP_MIN_DESCRIPTION) {
        return reply({ ok: false, message: "Önce firma tanıtımınızı yazıp kaydedin; öneri o metinden çıkar." }, 400);
      }
    } else {
      const person = await prisma.user.findUnique({ where: { id: user.id }, select: { name: true, biography: true } });
      ownerName = person?.name ?? "";
      description = person?.biography?.trim() ?? "";
      if (description.length < COMPANY_SETUP_MIN_DESCRIPTION) {
        return reply({ ok: false, message: "Önce profilinizdeki Hakkımda metnini yazıp kaydedin; öneri o metinden çıkar." }, 400);
      }
    }

    const remaining = await aiQuotaRemaining(user.id);
    if (remaining <= 0) {
      return reply({ ok: false, remaining: 0, message: `Bu ayki ${AI_MONTHLY_QUOTA} yapay zekâ kullanım hakkınız doldu. Kategorileri elle seçebilirsiniz.` }, 429);
    }

    const categories = await prisma.category.findMany({
      where: { isActive: true, slug: { not: UNRESOLVED_CATEGORY_SLUG } },
      select: { slug: true, name: true, description: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    const suggestion = await writeCompanySetupWith(resolveEngineConfig(), {
      companyName: ownerName,
      description,
      categories,
    });
    await recordAiUse(user.id, "company_setup");
    const names = new Map(categories.map((category) => [category.slug, category.name]));
    return reply({
      ok: true,
      categories: suggestion.categorySlugs.map((slug) => ({ slug, name: names.get(slug) ?? slug })),
      keywords: suggestion.keywords,
      remaining: remaining - 1,
    });
  } catch (error) {
    const entitlement = entitlementErrorResponse(error);
    if (entitlement) return entitlement;
    if (error instanceof AuthenticationError) return reply({ ok: false, message: error.message }, 401);
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, message: "Çok hızlı istek gönderildi. Biraz sonra tekrar deneyin." }, 429);
    }
    if (error instanceof AiToolUnavailable || (error instanceof Error && error.message === "empty_setup")) {
      return reply({ ok: false, message: "Öneri şu an hazırlanamadı. Kategorileri elle seçebilirsiniz." }, 503);
    }
    console.error("[company-setup]", error);
    return reply({ ok: false, message: "Öneri şu an hazırlanamadı." }, 500);
  }
}
