import { assertCompanyWriteAccess, assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { prisma } from "@/lib/prisma";

import { RequestValidationError } from "./request-schema";

/** Terminal history must remain readable. Soft-delete stays for drafts/active. */
export const REQUEST_DELETE_BLOCKED_STATUSES = new Set([
  "OFFER_SELECTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);

export function canDeleteRequestStatus(status: string) {
  return !REQUEST_DELETE_BLOCKED_STATUSES.has(status);
}

export class RequestDeleteNotAllowedError extends Error {
  constructor(message = "Anlaşmalı veya sonuçlanmış talepler silinemez.") {
    super(message);
    this.name = "RequestDeleteNotAllowedError";
  }
}

export async function deleteRequest(userId: string, requestId: string) {
  await assertSelectedCompanyWriteAccess(userId);
  const existing = await prisma.request.findFirst({
    where: {
      id: requestId,
      createdById: userId,
      deletedAt: null,
    },
    select: { id: true, title: true, status: true, companyId: true },
  });

  if (!existing) {
    throw new RequestValidationError(["Talep bulunamadı."]);
  }

  await assertCompanyWriteAccess(userId, existing.companyId);

  if (!canDeleteRequestStatus(existing.status)) {
    throw new RequestDeleteNotAllowedError();
  }

  const deleted = await prisma.request.updateMany({
    where: {
      id: existing.id,
      createdById: userId,
      status: existing.status,
      deletedAt: null,
      offers: { none: { status: "ACCEPTED" } },
    },
    data: { deletedAt: new Date() },
  });

  if (!deleted.count) throw new RequestDeleteNotAllowedError();
  return { id: existing.id, title: existing.title };
}
