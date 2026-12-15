import { prisma } from "@/lib/prisma";
import { assertCompanyWriteAccess } from "@/server/company/company-write-access";
import { requestExtensionState } from "./public-visibility";
import { RequestValidationError } from "./request-schema";

export const REQUEST_EXTEND_NOT_ALLOWED_MESSAGE =
  "Bu talebin süresi şu an uzatılamaz. Uzatma, sürenin bitmesine 7 gün kala ve süre dolduktan sonra açılır.";

/**
 * Talebin yayın süresini bir takvim ayı uzatır (kurucu, 2026-12-02). Kural
 * `requestExtensionState` içindedir; burada yalnız sahiplik ve yazma var.
 * Süresi dolmuş talep yalnız sahibinin açık işlemiyle yeniden açılır.
 */
export async function extendRequest(userId: string, requestId: string, now = new Date()) {
  const existing = await prisma.request.findFirst({
    where: { id: requestId, createdById: userId, deletedAt: null },
    select: {
      id: true, status: true, publishedAt: true, expiresAt: true, deletedAt: true, companyId: true,
      offerCount: true, categoryPausedAt: true, isModerationHidden: true,
      category: { select: { isActive: true } },
    },
  });
  if (!existing) throw new RequestValidationError(["Talep bulunamadı."]);
  await assertCompanyWriteAccess(userId, existing.companyId);
  const state = requestExtensionState(existing, now);
  if (!state.canExtend || !state.nextExpiresAt) {
    throw new RequestValidationError([REQUEST_EXTEND_NOT_ALLOWED_MESSAGE]);
  }
  // Compare-and-set against the deadline read above. Concurrent extensions,
  // moderation or accepting a bid must never reopen a closed transaction.
  const changed = await prisma.request.updateMany({
    where: {
      id: existing.id, createdById: userId, companyId: existing.companyId,
      status: existing.status, expiresAt: existing.expiresAt, publishedAt: existing.publishedAt,
      deletedAt: null, isModerationHidden: false, categoryPausedAt: null, category: { isActive: true },
      completedAt: null, cancelledAt: null, offers: { none: { status: "ACCEPTED" } },
    },
    data: {
      expiresAt: state.nextExpiresAt,
      ...(existing.status === "EXPIRED"
        ? { status: existing.offerCount > 0 ? "RECEIVING_OFFERS" as const : "PUBLISHED" as const }
        : {}),
    },
  });
  if (!changed.count) throw new RequestValidationError(["Talep değişti. Sayfayı yenileyip tekrar kontrol edin."]);
  return { id: existing.id, expiresAt: state.nextExpiresAt };
}
