import { prisma } from "@/lib/prisma";
import { assertCompanyWriteAccess } from "@/server/company/company-write-access";
import { requestExtensionState } from "./public-visibility";
import { RequestValidationError } from "./request-schema";

export const REQUEST_EXTEND_NOT_ALLOWED_MESSAGE =
  "Bu talebin süresi şu an uzatılamaz. Uzatma, sürenin bitmesine 7 gün kala ve süre dolduktan sonra açılır.";

/**
 * Talebin yayın süresini bir takvim ayı uzatır (kurucu, 2026-12-02). Kural
 * `requestExtensionState` içindedir; burada yalnız sahiplik ve yazma var.
 * Durum, eşleşmeler ve teklifler değişmez: talep aynı taleptir.
 */
export async function extendRequest(userId: string, requestId: string, now = new Date()) {
  const existing = await prisma.request.findFirst({
    where: { id: requestId, createdById: userId, deletedAt: null },
    select: { id: true, status: true, publishedAt: true, expiresAt: true, deletedAt: true, companyId: true },
  });
  if (!existing) throw new RequestValidationError(["Talep bulunamadı."]);
  await assertCompanyWriteAccess(userId, existing.companyId);
  const state = requestExtensionState(existing, now);
  if (!state.canExtend || !state.nextExpiresAt) {
    throw new RequestValidationError([REQUEST_EXTEND_NOT_ALLOWED_MESSAGE]);
  }
  return prisma.request.update({
    where: { id: existing.id },
    data: { expiresAt: state.nextExpiresAt },
    select: { id: true, expiresAt: true },
  });
}
