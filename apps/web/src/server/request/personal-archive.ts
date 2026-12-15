import { prisma } from "@/lib/prisma";

// This is only a private list preference. It never changes the request,
// offer, counterparty visibility, message access or completion eligibility.
const scope = "request.personal.archive.v1";
export async function archivedRequestIds(userId: string) {
  const rows = await prisma.idempotencyRecord.findMany({ where: { userId, scope }, select: { key: true } });
  return new Set(rows.map(row => row.key));
}

export async function changeArchive(userId: string, requestId: string, archive: boolean) {
  const key = { userId, scope, key: requestId };
  if (!archive) return prisma.idempotencyRecord.deleteMany({ where: key });
  const owned = await prisma.request.findFirst({
    where: { id: requestId, createdById: userId, deletedAt: null,
      status: { in: ["OFFER_SELECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] },
    },
    select: { id: true },
  });
  if (owned) await prisma.idempotencyRecord.upsert({
    where: { userId_scope_key: key }, create: { ...key, resourceId: requestId }, update: {},
  });
}
