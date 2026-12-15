import { authErrorResponse, entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { readIdempotencyKeyFromRequest } from "@/lib/observability/idempotency";
import { reorderInterval } from "@/lib/request/reorder";
import { assertRateLimit, userKey } from "@/lib/observability/rate-limit";
import { DomainError } from "@/lib/observability/errors";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { requireUser } from "@/server/auth/require-user";
import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { invitePreferredCompany } from "@/server/request/no-offer-recovery";
import { changeReorder, previousPurchase, ReorderError } from "@/server/request/reorder";

function error(message: string, status = 400) {
  return Response.json({ ok: false, message }, { status });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    return error("Geçersiz istek.", 403);
  }
  try {
    const { id: userId } = await requireUser();
    const body = await request.json().catch(() => null);
    const { action, requestId, keys } = body ?? {};
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId)) {
      return error("Talep seçin.");
    }
    if (action === "forget" || action === "cancel") {
      // Revocation only removes this user's opt-in. It cannot mutate a company request.
      await changeReorder({ userId, companyId: null }, requestId, { action });
      return Response.json({ ok: true });
    }
    assertRateLimit({ key: userKey("request.reorder", userId), limit: 20, windowMs: 60_000 });
    await assertUserCanAct(userId);
    const companyId = await assertSelectedCompanyWriteAccess(userId);
    const owner = { userId, companyId };
    if (action === "invite") {
      const prior = await previousPurchase(owner, requestId, true);
      const firm = prior?.company;
      if (!firm || firm.deletedAt || firm.id !== prior.offer.companyId ||
          !await invitePreferredCompany(userId, requestId, firm.id)) {
        return error("Firma daha önce davet edildi veya şu an teklif veremiyor.", 409);
      }
      return Response.json({ ok: true });
    }
    if (action === "remind") {
      const days = reorderInterval(body.days);
      if (!days) return error("Hatırlatma aralığı seçin.");
      await changeReorder(owner, requestId, { action, days });
      return Response.json({ ok: true });
    }
    if (!["save", "use", "repeat"].includes(action) || !Array.isArray(keys) ||
        keys.length > 40 || keys.some((key) => typeof key !== "string" || key.length > 60)) {
      return error("Seçili özellikler geçersiz.");
    }
    const result = await changeReorder(owner, requestId, { action, keys }, readIdempotencyKeyFromRequest(request));
    return Response.json({ ok: true, ...result });
  } catch (cause) {
    const response = authErrorResponse(cause) ?? entitlementErrorResponse(cause);
    if (response) return response;
    if (cause instanceof DomainError) return error(cause.userMessage, cause.status);
    if (cause instanceof ReorderError) return error(cause.message, 409);
    return error("İşlem şu anda tamamlanamadı. Tekrar deneyin.", 503);
  }
}
