import { printingAllowed, readPrintingJob } from "@/server/request/printing-job";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import { payingWorkspaceWhere } from "@/lib/membership/paying-workspace";
import { explicitQuantity, preferenceConflict } from "@/lib/monetization/company-match-preference";
import { BILATERAL_COMPLETED_WHERE } from "@/lib/offer/deal-completion";
import { prisma } from "@/lib/prisma";
import { withinBuyerArea } from "@/lib/request/no-offer-recovery";
import { isReviewCategory } from "@/lib/request/review-correction";
import { preferenceKey, readCompanyPreferences } from "@/server/company/matching-preferences";
import { declinedMatchIds } from "./decline-feedback";
import { publicRequestWhere } from "./public-visibility";

type DB = Prisma.TransactionClient;
const available = (now: Date) => ({
  status: "ACTIVE", deletedAt: null,
  OR: [{ moderationRestrictedUntil: null }, { moderationRestrictedUntil: { lte: now } }],
} satisfies Prisma.UserWhereInput);
const activeWriter = (now: Date) => ({
  status: "ACTIVE", role: { in: [...COMPANY_STORED_WRITE_ROLES] },
  user: available(now),
} satisfies Prisma.CompanyMemberWhereInput);

export function recoveryRequest(
  db: DB, id: string, now: Date,
  options: { ownerId?: string; preferredCompanyId?: string; listRequoteCandidates?: boolean } = {},
) {
  return db.request.findFirst({
    where: {
      ...publicRequestWhere(now), id, publishedAt: { lte: now }, completedAt: null, cancelledAt: null,
      createdById: options.ownerId, createdBy: available(now),
      // Candidate lists exclude each existing bidder through recoveryCompanies.
      // Delivery still requires the selected firm to have no active offer.
      offers: { none: options.listRequoteCandidates ? { status: "ACCEPTED" } : { OR: [
        { status: "ACCEPTED" },
        options.preferredCompanyId
          ? { companyId: options.preferredCompanyId, status: { not: "DRAFT" } }
          : { status: { not: "DRAFT" }, isModerationHidden: false, submittedAt: { not: null } },
      ] } },
    },
    select: {
      id: true, createdById: true, companyId: true, title: true, description: true, rawInput: true,
      discoveryProjection: true,
      budgetMin: true, budgetMax: true, currency: true, deadlineAt: true,
      city: true, district: true, country: true, publishedAt: true, updatedAt: true, categoryId: true,
      category: { select: { id: true, name: true, slug: true, isActive: true } },
      _count: { select: { matches: true } },
    },
  });
}

export type RecoveryRequest = NonNullable<Awaited<ReturnType<typeof recoveryRequest>>>;

// Page views can update updatedAt. Bind approvals to actual published contents instead.
export function recoveryVersion(request: RecoveryRequest) {
  return createHash("sha256").update(JSON.stringify([
    request.id, request.createdById, request.companyId, request.publishedAt, request.categoryId,
    request.title, request.description, request.rawInput, request.country, request.city, request.district,
    request.budgetMin, request.budgetMax, request.currency, request.deadlineAt,
    ...(readPrintingJob(request) !== undefined ? [request.discoveryProjection] : []),
  ])).digest("hex");
}

export async function lockRecoveryRequest(tx: DB, requestId: string) {
  await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${requestId} FOR UPDATE`;
}

export async function ownerCanWrite(tx: DB, request: RecoveryRequest) {
  if (!request.companyId) return true;
  return !!await tx.companyMember.findFirst({
    where: {
      ...activeWriter(new Date()), userId: request.createdById, companyId: request.companyId,
      company: { deletedAt: null, status: "ACTIVE" },
    },
    select: { id: true },
  });
}

function invitationId(requestId: string, companyId: string) {
  return "recovery-invite-" + createHash("sha256").update(JSON.stringify([requestId, companyId])).digest("hex");
}

/** Only firms within the existing commercial and geographic scope qualify.
 * Reuse this predicate for suggestions AND immediately before each write.
 */
export async function recoveryCompanies(
  db: DB, request: RecoveryRequest, now: Date, options: { companyId?: string; newOnly?: boolean; companyIds?: string[] } = {},
) {
  if (!isReviewCategory(request.category)) return [];
  const requestId = request.id;
  const writer = activeWriter(now);
  const rows = await db.company.findMany({
    where: {
      id: { equals: options.companyId, in: options.companyIds, not: request.companyId ?? undefined },
      status: "ACTIVE", deletedAt: null, country: request.country,
      createdById: { not: request.createdById },
      categories: { some: { categoryId: request.categoryId } },
      ...payingWorkspaceWhere(now),
      members: { none: { userId: request.createdById, status: "ACTIVE" }, some: writer },
      offers: { none: { requestId, status: { not: "DRAFT" } } },
      ...(options.newOnly && { requestMatches: { none: { requestId } } }),
    },
    orderBy: [{ isVerified: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: 5000,
    select: {
      id: true, name: true, city: true, district: true,
      members: { where: writer, select: { userId: true }, orderBy: [{ role: "asc" }, { id: "asc" }], take: 1 },
      requestMatches: { where: { requestId }, select: { id: true } },
    },
  });
  const local = rows.filter(firm => firm.members.length && withinBuyerArea(request, firm));
  if (!local.length) return [];

  const matchIds = local.flatMap(firm => firm.requestMatches.map(match => match.id));
  const [declined, sent, prefs, quantity] = await Promise.all([
    declinedMatchIds(db, requestId, request.publishedAt, matchIds),
    db.notification.findMany({
      where: { requestId, id: { in: local.map(firm => invitationId(requestId, firm.id)) } },
      select: { id: true },
    }),
    readCompanyPreferences(db, local.map(firm => firm.id), [request.categoryId]),
    db.requestFieldValue.findMany({
      where: { requestId, field: { key: { in: ["quantity", "unit", "quantityUnit"] } } },
      select: { field: { select: { key: true } }, textValue: true, numberValue: true },
    }),
  ]);
  const skip = new Set(sent.map(row => row.id));
  const units = explicitQuantity(quantity);
  const printingJob = readPrintingJob(request, now);
  return local.filter(firm =>
    !skip.has(invitationId(requestId, firm.id)) &&
    !firm.requestMatches.some(match => declined.has(match.id)) &&
    !preferenceConflict(prefs.get(preferenceKey(firm.id, request.categoryId)), request.city, units) &&
    printingAllowed(printingJob, prefs.get(preferenceKey(firm.id, request.categoryId)))
  ).map(firm => ({
    id: firm.id, name: firm.name, city: firm.city, recipient: firm.members[0].userId,
    matched: firm.requestMatches.length > 0,
  })).sort((a, b) => Number(a.matched) - Number(b.matched));
}

export const REMATCH_LIMIT = 20;

/** No email fan-out. One active writer per company, once across both invitation paths. */
export async function deliverRecovery(
  tx: DB, request: RecoveryRequest, now: Date, companyId?: string,
) {
  if (companyId) {
    // Serialize with an explicit decline on the same match.
    await tx.$queryRaw`SELECT id FROM "RequestMatch"
      WHERE "requestId" = ${request.id} AND "companyId" = ${companyId} FOR UPDATE`;
  }
  const companies = (await recoveryCompanies(tx, request, now, { companyId, newOnly: !companyId }))
    .slice(0, companyId ? 1 : REMATCH_LIMIT);
  if (!companies.length) return [];
  const requestId = request.id;
  await tx.requestMatch.createMany({
    skipDuplicates: true,
    data: companies.map(firm => ({
      requestId, companyId: firm.id, score: request.city ? 100 : 80,
      matchReason: request.city ? "Kategori ve teslim bölgesi" : "Kategori", notifiedAt: now,
    })),
  });
  await tx.notification.createMany({
    data: companies.map(firm => ({
      id: invitationId(requestId, firm.id), userId: firm.recipient, companyId: firm.id,
      type: "NEW_REQUEST_MATCH", requestId, title: "Teklif vermeye davetlisiniz",
      message: "“" + request.title + "” için talep ayrıntılarını inceleyebilir ve uygunsa teklif verebilirsiniz.",
      actionUrl: "/panel/talepler/" + requestId,
    })),
  });
  if (companies[0].matched) {
    await tx.requestMatch.updateMany({ where: { requestId, companyId, notifiedAt: null }, data: { notifiedAt: now } });
  }
  return companies.map(firm => firm.id);
}

/** Called only after the buyer explicitly selects a previous trading partner. */
export async function invitePreferredCompany(userId: string, requestId: string, companyId: string): Promise<boolean> {
  if (!userId || !requestId || !companyId) return false;
  return prisma.$transaction(async tx => {
    await lockRecoveryRequest(tx, requestId);
    const now = new Date();
    const request = await recoveryRequest(tx, requestId, now, { ownerId: userId, preferredCompanyId: companyId });
    if (!request || !await ownerCanWrite(tx, request)) return false;
    const prior = await tx.dealOutcome.findFirst({
      where: {
        ...BILATERAL_COMPLETED_WHERE, buyerUserId: userId, companyId, requestId: { not: requestId },
        request: { companyId: request.companyId, createdById: userId, deletedAt: null, isModerationHidden: false },
        offer: { isModerationHidden: false, companyId },
      },
      select: { id: true },
    });
    return !!prior && (await deliverRecovery(tx, request, now, companyId)).length === 1;
  });
}
