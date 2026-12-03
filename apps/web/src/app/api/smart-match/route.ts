import { NextResponse } from "next/server";

import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { requireEntitledFeature } from "@/lib/membership/require-entitled-feature";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { assertCompanyMembership, getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { computeMissingFits, type FitOwner } from "@/server/ai/smart-match";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";

export const runtime = "nodejs";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * AKILLI EŞLEŞTİRME (kurucu, 2026-12-03). "Size uygun" sekmesi açılınca,
 * uyumu henüz hesaplanmamış talepler için çağrılır. Uyum firma ve talep başına
 * bir kez hesaplanıp saklanır; firmanın aylık hakkından DÜŞMEZ (bu yüzden
 * burada kota sayımı yoktur). Uç yalnız uyum yazar; hiçbir talebi gizlemez,
 * listeyi sunucu yeniden çizerken sıralar. Bağlantı düşerse kurallı sıra kalır.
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
    await requireEntitledFeature(user.id, "smart_matching");
    assertRateLimit({ key: `smart-match:${user.id}`, limit: 10, windowMs: 60_000 });

    /* Firma çalışma alanında firma, firması olmayan hesapta kişi (kurucu, 2026-12-03). */
    const workspace = await getCompanyWorkspace(user.id);
    let owner: FitOwner = { kind: "user", id: user.id };
    if (workspace) {
      const membership = await assertCompanyMembership(user.id, workspace.companyId);
      if (!membership) return reply({ ok: false, message: "Bu firmanın üyesi değilsiniz." }, 403);
      owner = { kind: "company", id: workspace.companyId };
    }

    const body = (await request.json().catch(() => ({}))) as { requestIds?: unknown };
    const requestIds = (Array.isArray(body.requestIds) ? body.requestIds : [])
      .filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64)
      .slice(0, 40);
    if (requestIds.length === 0) return reply({ ok: true, computed: 0 });

    const computed = await computeMissingFits(owner, user.id, requestIds);
    return reply({ ok: true, computed });
  } catch (error) {
    const entitlement = entitlementErrorResponse(error);
    if (entitlement) return entitlement;
    if (error instanceof AuthenticationError) return reply({ ok: false, message: error.message }, 401);
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, message: "Çok hızlı istek gönderildi." }, 429);
    }
    if (error instanceof AiToolUnavailable) return reply({ ok: false, message: "Sıralama şu an yapılamadı." }, 503);
    console.error("[smart-match]", error);
    return reply({ ok: false, message: "Sıralama şu an yapılamadı." }, 500);
  }
}
