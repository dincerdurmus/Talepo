import { countBillableOffers, trackOfferBonus } from "@/lib/membership/billable-offer";
import { assertOfferDecision, type OfferDecisionVersion } from "@/server/offer/offer-decision";
import { formatOfferValidity, offerValidityDay } from "@/lib/offer/validity";
import { calculateOfferCost, offerCostObservation, parseOfferQuantity, readOfferCost, type OfferCost } from "@/lib/offer/offer-cost";
import { assertCompanyWriteAccess, assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import type { Prisma } from "@/generated/prisma/client";
import {
  assertCanAccessRequest,
  assertCanSubmitOffer,
} from "@/lib/membership/assert-entitlement";
import { containsBlockedContactInfo, sanitizeCommercialText } from "@/lib/membership/contact-filter";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { EntitlementError, type EntitlementContext } from "@/lib/membership/types";
import { isPrismaUniqueViolation } from "@/lib/observability/idempotency";
import { createSubsystemLogger } from "@/lib/observability/logger";
import { ProductEventName, trackProductEvent } from "@/lib/observability/product-events";
import { resolveProvinceTelemetry } from "@/lib/observability/province-allowlist";
import {
  collectSubmittedCommercialLockIssues,
  OFFER_NO_LONGER_EDITABLE_MESSAGE,
} from "@/lib/offer/submitted-commercial-lock";
import { prisma } from "@/lib/prisma";
import { publicRequestExpiryFilter, requestPublicationState } from "@/server/request/public-visibility";
import { resolveOfferCommercialAmount } from "@/lib/offer/commercial-amount";
import { LEGACY_CHAT_NEGOTIATE_CLOSED_MESSAGE } from "@/lib/offer/offer-negotiation";
import { assertNegotiationWriteAccess, resolveNegotiationActorSide } from "@/server/offer/offer-negotiation-access";
import {
  persistOfferAttribution,
  resolveOfferAttribution,
} from "@/server/offer/resolve-offer-attribution";

const log = createSubsystemLogger("offer");

import { createNotification } from "../notifications/create-notification";
import { createPendingDealOutcome } from "../price-intelligence/deal-outcome";
import {
  recordAcceptedOfferObservation,
  recordOfferPriceObservation,
} from "../price-intelligence/record-observation";

export class OfferQuotaExceededError extends Error {
  constructor(message = "Aylık ücretsiz teklif hakkınız doldu.") {
    super(message);
    this.name = "OfferQuotaExceededError";
  }
}

export class OfferValidationError extends Error {
  issues: string[];

  constructor(issues: string[]) {
    super(issues[0] ?? "Teklif bilgileri geçersiz.");
    this.name = "OfferValidationError";
    this.issues = issues;
  }
}

type OfferSubmission = {
  expectedRequestUpdatedAt?: string;
  validUntil?: Date | null;
};

type CreateOfferInput = OfferSubmission & {
  requestId: string;
  description: string;
  amount: number;
  cost?: unknown;
  deliveryDays?: number;
  title?: string;
  /**
   * When true, leave mediaFinalizedAt null so the submitter can attach
   * 0–5 photos immediately after create. Default locks an empty set.
   */
  deferMediaFinalize?: boolean;
  /**
   * Signed acquisition touch from a product surface. Never trust bare source enums.
   * Missing/invalid → UNKNOWN attribution row.
   */
  attributionTouch?: string | null;
};

type UpdateOfferInput = OfferSubmission & {
  expectedOfferUpdatedAt?: string;
  description: string;
  /** Present only when the client attempted to send amount. */
  amount?: number;
  amountProvided?: boolean;
  deliveryDays?: number | null;
  deliveryDaysProvided?: boolean;
  title?: string;
};

type Tx = Prisma.TransactionClient;

const AWAITING_RESPONSE_STATUSES = ["SUBMITTED", "VIEWED"] as const;
const BLOCKING_OFFER_STATUSES = [
  "DRAFT",
  "SUBMITTED",
  "VIEWED",
  "ACCEPTED",
] as const;

// Serialize all decisions on a request before locking any individual offer.
// In particular an edit and an acceptance must never validate different terms.
async function lockRequest(tx: Tx, requestId: string) {
  await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${requestId} FOR UPDATE`;
}

function checkSubmission(input: OfferSubmission, updatedAt: Date, now: Date, expiresAt: Date | null) {
  if (input.expectedRequestUpdatedAt !== undefined && input.expectedRequestUpdatedAt !== updatedAt.toISOString()) {
    throw new OfferValidationError(["Talep değişti. Güncel koşulları inceleyip teklifinizi yeniden gönderin."]);
  }
  if (input.validUntil != null && !(input.validUntil.getTime() > now.getTime())) {
    throw new OfferValidationError(["Teklifin geçerlilik tarihi geçmiş olamaz."]);
  }
  if (input.validUntil && expiresAt && offerValidityDay(input.validUntil) > offerValidityDay(expiresAt)) {
    throw new OfferValidationError(["Teklifin geçerlilik tarihi talebin bitiş gününden sonra olamaz."]);
  }
  // Null follows future request extensions. An explicit date remains fixed.
  return input.validUntil && expiresAt && input.validUntil > expiresAt ? expiresAt : input.validUntil;
}

// A legacy quote can predate request revision tracking. Only block an
// unambiguous mismatch in the same unit, never assume a conversion or a range.
async function checkFullQuantity(tx: Tx, requestId: string, cost: OfferCost | null, accepting = false) {
  const terms = cost?.terms;
  if (terms?.scope !== "FULL" || !terms.quantity || !terms.unit) return;
  const request = await tx.request.findUniqueOrThrow({
    where: { id: requestId },
    select: { fieldValues: {
      where: { field: { key: { in: ["quantity", "commonQuantity"] } } },
      select: { textValue: true, numberValue: true },
    } },
  });
  for (const field of request.fieldValues) {
    const raw = field.textValue?.trim().toLocaleLowerCase("tr-TR") ?? "";
    const quantity = raw.endsWith(terms.unit)
      ? parseOfferQuantity(raw.slice(0, -terms.unit.length), terms.unit)
      : terms.unit === "adet" ? parseOfferQuantity(raw || String(field.numberValue ?? ""), "adet") : null;
    if (quantity !== null && quantity !== terms.quantity) {
      throw new OfferValidationError([accepting
        ? "Tam kapsamlı teklifin miktarı taleple uyuşmuyor. Satıcıdan güncel teklif isteyin."
        : "Tam kapsamlı teklifte talep edilen miktarı girin. Daha azı için kısmi kapsamı seçin."]);
    }
  }
}

async function lockDecision(
  tx: Tx,
  offer: { id: string; requestId: string; updatedAt: Date },
  expected?: Partial<OfferDecisionVersion>,
) {
  await lockRequest(tx, offer.requestId);
  await tx.$queryRaw`SELECT id FROM "Offer" WHERE id = ${offer.id} FOR UPDATE`;
  const current = await tx.offer.findUniqueOrThrow({
    where: { id: offer.id },
    select: {
      status: true, updatedAt: true, validUntil: true, isModerationHidden: true,
      negotiations: { where: { status: "PENDING" }, select: { id: true }, take: 1 },
      request: { select: {
        updatedAt: true, status: true, publishedAt: true, expiresAt: true, deletedAt: true,
        categoryPausedAt: true, isModerationHidden: true, category: { select: { isActive: true } },
      } },
    },
  });
  const now = new Date();
  if (current.isModerationHidden || (current.status !== "SUBMITTED" && current.status !== "VIEWED")) {
    throw new OfferValidationError(["Teklif artık işleme açık değil. Sayfayı yenileyin."]);
  }
  if (current.validUntil && current.validUntil <= now) {
    throw new OfferValidationError(["Teklifin geçerlilik süresi doldu. Yeni bir teklif gerekiyor."]);
  }
  const publication = requestPublicationState(current.request, now);
  if (!publication.isPublished) {
    throw new OfferValidationError(["Talebin süresi doldu veya talep artık tekliflere kapalı."]);
  }
  assertOfferDecision({
    expectedUpdatedAt: expected?.expectedUpdatedAt ?? offer.updatedAt.toISOString(),
    expectedPendingId: expected?.expectedPendingId,
  }, current.updatedAt, current.negotiations[0]?.id ?? null);
  return { now, requestVersion: current.request.updatedAt, expiresAt: publication.expiresAt };
}

// Release the active-offer unique key when a seller's deadline has elapsed.
// This runs under the request lock even if no background job has run.
async function expireElapsedOffers(tx: Tx, requestId: string, now: Date) {
  const expired = await tx.offer.findMany({
    where: { requestId, status: { in: [...AWAITING_RESPONSE_STATUSES] }, validUntil: { lte: now } },
    select: { id: true },
  });
  if (!expired.length) return;
  const ids = expired.map(({ id }) => id);
  await tx.offer.updateMany({
    where: { id: { in: ids }, status: { in: [...AWAITING_RESPONSE_STATUSES] } },
    data: { status: "EXPIRED", expiredAt: now },
  });
  await tx.offerNegotiation.updateMany({
    where: { offerId: { in: ids }, status: "PENDING" },
    data: { status: "CANCELLED", respondedAt: now },
  });
}

function validateOfferFields(input: {
  description: string;
  amount: number;
}) {
  const issues: string[] = [];

  if (!input.description || input.description.trim().length < 10) {
    issues.push("Teklif açıklaması en az 10 karakter olmalı.");
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    issues.push("Geçerli bir teklif tutarı girin.");
  }
  if (containsBlockedContactInfo(input.description)) {
    issues.push(
      "Teklif metninde telefon, IBAN veya platform dışı iletişim bilgisi paylaşılamaz.",
    );
  }

  return issues;
}

/** Active offer for the current supplier subject on a request (company or personal). */
export async function findSupplierOfferOnRequest(
  userId: string,
  requestId: string,
) {
  const entitlements = await resolveEntitlements(
    userId,
    await getCompanyContextOptions(),
  );

  const visibleOffer: Prisma.OfferWhereInput = {
    status: { notIn: ["DRAFT", "EXPIRED"] },
    OR: [
      { status: { notIn: [...AWAITING_RESPONSE_STATUSES] } },
      { validUntil: null }, { validUntil: { gt: new Date() } },
    ],
  };
  if (entitlements.subject.type === "company") {
    return prisma.offer.findFirst({
      where: {
        requestId,
        companyId: entitlements.subject.id,
        ...visibleOffer,
      },
      orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        status: true,
        description: true,
        amount: true,
        currency: true,
        validUntil: true, updatedAt: true,
        priceObservations: offerCostObservation,
        deliveryDays: true,
        title: true,
        conversation: { select: { id: true } },
        media: {
          orderBy: { sortOrder: "asc" },
          select: { id: true },
        },
      },
    });
  }

  return prisma.offer.findFirst({
    where: {
      requestId,
      submittedById: userId,
      companyId: null,
      ...visibleOffer,
    },
    orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      status: true,
      description: true,
      amount: true,
      currency: true,
      validUntil: true, updatedAt: true,
      priceObservations: offerCostObservation,
      deliveryDays: true,
      title: true,
      conversation: { select: { id: true } },
      media: {
        orderBy: { sortOrder: "asc" },
        select: { id: true },
      },
    },
  });
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

async function lockEntitlementSubject(tx: Tx, ctx: EntitlementContext) {
  if (ctx.subject.type === "company") {
    await tx.$queryRaw`SELECT id FROM "Company" WHERE id = ${ctx.subject.id} FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${ctx.subject.id} FOR UPDATE`;
  }
}

async function countUsedOffersInTx(
  tx: Tx,
  ctx: EntitlementContext,
  monthStart: Date,
) {
  return countBillableOffers(tx, ctx.subject, monthStart);
}

async function readBonusCreditsInTx(tx: Tx, ctx: EntitlementContext) {
  if (ctx.subject.type === "company") {
    const company = await tx.company.findUnique({
      where: { id: ctx.subject.id },
      select: { bonusOfferCredits: true },
    });
    return company?.bonusOfferCredits ?? 0;
  }

  const user = await tx.user.findUnique({
    where: { id: ctx.userId },
    select: { bonusOfferCredits: true },
  });
  return user?.bonusOfferCredits ?? 0;
}

export async function createOffer(userId: string, input: CreateOfferInput, automation?:{
  companyId:string; verify:(tx:Tx)=>Promise<void>; attach:(tx:Tx,offerId:string)=>Promise<void>
}) {
  if(automation) await assertCompanyWriteAccess(userId,automation.companyId);
  else await assertSelectedCompanyWriteAccess(userId);
  const started = Date.now();
  const issues: string[] = [];

  if (!input.requestId) issues.push("Talep bilgisi eksik.");
  issues.push(...validateOfferFields(input));
  const cost = calculateOfferCost(input.cost);
  if (input.cost !== undefined && (!cost || cost.amountCents / 100 !== input.amount)) {
    issues.push("Teklif tutarı ile fiyat, miktar, KDV veya nakliye bilgileri uyuşmuyor.");
  }

  if (issues.length) {
    throw new OfferValidationError(issues);
  }

  const entitlements = await resolveEntitlements(
    userId,
    automation ? {companyId:automation.companyId} : await getCompanyContextOptions(),
  );

  try {
    assertCanSubmitOffer(entitlements);
  } catch (error) {
    if (error instanceof EntitlementError && (error.code === "QUOTA_EXCEEDED" || error.code === "OFFER_QUOTA_EXCEEDED")) {
      throw new OfferQuotaExceededError(error.message);
    }
    throw error;
  }

  const request = await prisma.request.findFirst({
    where: {
      id: input.requestId,
      deletedAt: null,
      isModerationHidden: false,
      categoryPausedAt: null, category: { isActive: true },
      AND: [publicRequestExpiryFilter()],
      createdById: { not: userId },
      status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
    },
    select: {
      id: true,
      title: true,
      currency: true,
      createdById: true,
      updatedAt: true,
      visibleToSuppliersAt: true,
      // DW-2 köprüsü: kategori + il (il yalnız kanonik çözümleyiciden geçer).
      city: true,
      category: { select: { slug: true } },
    },
  });

  if (!request) {
    throw new OfferValidationError(["Talep bulunamadı veya teklife kapalı."]);
  }

  if (cost && cost.terms.currency !== request.currency) {
    throw new OfferValidationError(["Teklif para birimi talep ile aynı olmalı."]);
  }

  try {
    assertCanAccessRequest(entitlements, request);
  } catch (error) {
    if (error instanceof EntitlementError) {
      throw new OfferValidationError([error.message]);
    }
    throw error;
  }

  const companyId =
    entitlements.subject.type === "company" ? entitlements.subject.id : null;

  if(automation && companyId!==automation.companyId) throw Error("Inactive seller");
  const sanitizedDescription = sanitizeCommercialText(input.description.trim());
  const attribution = await resolveOfferAttribution({
    userId,
    requestId: input.requestId,
    companyId,
    attributionTouch: input.attributionTouch,
  });

  const notice = (offerId: string) => ({
    userId: request.createdById, type: "NEW_OFFER" as const,
    title: "Talebinize yeni teklif geldi",
    message: `“${request.title}” talebinize yeni bir teklif gönderildi.`,
    actionUrl: "/panel/gelen-teklifler", requestId: request.id,
    offerId, companyId: companyId ?? undefined,
  });

  let offer;
  try {
    offer = await prisma.$transaction(async (tx) => {
      await lockRequest(tx, request.id);
      const locked = await tx.request.findUnique({
        where: { id: request.id },
        select: {
          updatedAt: true, status: true, publishedAt: true, expiresAt: true, deletedAt: true,
          categoryPausedAt: true, isModerationHidden: true, category: { select: { isActive: true } },
        },
      });
      // Serialize concurrent offer submissions for the same quota subject.
      await lockEntitlementSubject(tx, entitlements);
      await automation?.verify(tx);
      const now = new Date();
      const publication = locked && requestPublicationState(locked, now);
      if (!locked || !publication?.isPublished) {
        throw new OfferValidationError(["Talep artık tekliflere açık değil."]);
      }
      const validUntil = checkSubmission({
        ...input,
        expectedRequestUpdatedAt: input.expectedRequestUpdatedAt ?? request.updatedAt.toISOString(),
      }, locked.updatedAt, now, publication.expiresAt);
      await checkFullQuantity(tx, request.id, cost);
      await expireElapsedOffers(tx, request.id, now);

      // Re-check duplicate under lock (app-level); DB partial unique is the hard gate.
      const raced = await tx.offer.findFirst({
        where: {
          requestId: input.requestId,
          status: { in: [...BLOCKING_OFFER_STATUSES] },
          ...(companyId
            ? { companyId }
            : { submittedById: userId, companyId: null }),
        },
        select: { id: true },
      });
      if (raced) {
        throw new OfferValidationError(["Bu talebe zaten teklif verdiniz."]);
      }

      // Re-check quota under lock (race-safe).
      if (!entitlements.quota.isUnlimited && entitlements.quota.limit !== null) {
        const monthStart = startOfMonth(now);
        const used = await countUsedOffersInTx(tx, entitlements, monthStart);
        const bonusCredits = await readBonusCreditsInTx(tx, entitlements);
        const remaining =
          Math.max(0, entitlements.quota.limit - used) + Math.max(0, bonusCredits);

        if (remaining <= 0) {
          throw new OfferQuotaExceededError();
        }
      }

      const created = await tx.offer.create({
        data: {
          requestId: input.requestId,
          submittedById: userId,
          companyId,
          title: input.title?.trim() || null,
          description: sanitizedDescription,
          amount: cost ? cost.amountCents / 100 : input.amount,
          currency: cost?.terms.currency ?? request.currency,
          validUntil,
          deliveryDays: input.deliveryDays,
          status: "SUBMITTED",
          submittedAt: now,
          mediaFinalizedAt: input.deferMediaFinalize ? null : now,
        },
        select: {
          id: true,
          requestId: true,
          amount: true,
          currency: true,
          mediaFinalizedAt: true,
        },
      });

      // The original terms and the commercial amount must commit together.
      if (cost) await recordOfferPriceObservation(created.id, tx, cost);
      if (automation) {
        await automation.attach(tx, created.id);
        // Automatic offers and both in-app notices commit together. Never
        // dispatch an email or start an external delivery on the timer's behalf.
        await tx.notification.create({ data: notice(created.id) });
      }
      await persistOfferAttribution(tx, created.id, attribution);

      await tx.request.update({
        where: { id: input.requestId },
        data: {
          offerCount: await tx.offer.count({
            where: { requestId: request.id, status: { in: [...AWAITING_RESPONSE_STATUSES] } },
          }),
          // Receiving another quote does not change what the buyer requested.
          updatedAt: locked.updatedAt,
          status: "RECEIVING_OFFERS",
        },
      });

      /**
       * Consume bonus only after included monthly quota is exhausted.
       * Unlimited plans never consume bonus.
       * usedBefore = offers already counted before this create.
       */
      if (!entitlements.quota.isUnlimited && entitlements.quota.limit !== null) {
        const monthStart = startOfMonth(now);
        const usedAfter = await countUsedOffersInTx(tx, entitlements, monthStart);
        const usedBefore = Math.max(0, usedAfter - 1);

        if (usedBefore >= entitlements.quota.limit) {
          if (entitlements.subject.type === "company") {
            const updated = await tx.company.updateMany({
              where: {
                id: entitlements.subject.id,
                bonusOfferCredits: { gt: 0 },
              },
              data: { bonusOfferCredits: { decrement: 1 } },
            });
            if (updated.count === 0) {
              throw new OfferQuotaExceededError();
            }
          } else {
            const updated = await tx.user.updateMany({
              where: {
                id: userId,
                bonusOfferCredits: { gt: 0 },
              },
              data: { bonusOfferCredits: { decrement: 1 } },
            });
            if (updated.count === 0) {
              throw new OfferQuotaExceededError();
            }
          }
          await trackOfferBonus(tx, created.id, userId, companyId);
        }
      }

      return created;
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      throw new OfferValidationError(["Bu talebe zaten teklif verdiniz."]);
    }
    throw error;
  }

  if (!automation) {
    try {
      await createNotification(notice(offer.id));
    } catch (notificationError) {
      console.error("[createOffer] Bildirim oluşturulamadı:", notificationError);
    }
  }

  try {
    if (!cost) await recordOfferPriceObservation(offer.id);
  } catch (observationError) {
    log.warn("provider.price.failed", {
      outcome: "failure",
      requestId: request.id,
      context: {
        operation: "recordOfferPriceObservation",
        errorName:
          observationError instanceof Error ? observationError.name : "unknown",
      },
    });
  }

  trackProductEvent({
    eventName: ProductEventName.OFFER_SUBMITTED,
    actorType: companyId ? "corporate" : "seller",
    surface: "api.offers",
    plan: entitlements.effectivePlanTier,
    requestId: request.id,
    companyId: companyId ?? undefined,
    metadata: {
      offerId: offer.id,
      // DW-2 köprü alanları (2026-08-31); il yalnız kanonik çözümleyiciden.
      categoryId: request.category?.slug,
      provinceCode: resolveProvinceTelemetry(request.city).provinceCode,
    },
  });
  log.info("offer.created", {
    outcome: "success",
    durationMs: Date.now() - started,
    requestId: request.id,
    userId,
    companyId: companyId ?? undefined,
    context: { offerId: offer.id },
  });

  return offer;
}

export async function updateOffer(
  userId: string,
  offerId: string,
  input: UpdateOfferInput,
) {
  await assertSelectedCompanyWriteAccess(userId);
  const descriptionIssues: string[] = [];
  if (!input.description || input.description.trim().length < 10) {
    descriptionIssues.push("Teklif açıklaması en az 10 karakter olmalı.");
  }
  if (containsBlockedContactInfo(input.description)) {
    descriptionIssues.push(
      "Teklif metninde telefon, IBAN veya platform dışı iletişim bilgisi paylaşılamaz.",
    );
  }
  if (descriptionIssues.length) {
    throw new OfferValidationError(descriptionIssues);
  }

  const entitlements = await resolveEntitlements(
    userId,
    await getCompanyContextOptions(),
  );

  const companyId =
    entitlements.subject.type === "company" ? entitlements.subject.id : null;

  const ownerWhere = companyId
    ? { companyId }
    : { submittedById: userId, companyId: null };

  const existing = await prisma.offer.findFirst({
    where: {
      id: offerId,
      status: { in: [...AWAITING_RESPONSE_STATUSES] },
      isModerationHidden: false,
      ...ownerWhere,
      request: {
        deletedAt: null,
        isModerationHidden: false,
        categoryPausedAt: null, category: { isActive: true },
        AND: [publicRequestExpiryFilter()],
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
      },
    },
    select: {
      id: true,
      requestId: true,
      updatedAt: true,
      companyId: true,
      amount: true,
      deliveryDays: true,
      description: true,
      title: true,
      validUntil: true,
      request: {
        select: {
          createdById: true,
        },
      },
    },
  });

  if (!existing) {
    throw new OfferValidationError([OFFER_NO_LONGER_EDITABLE_MESSAGE]);
  }

  await assertCompanyWriteAccess(userId, existing.companyId);

  const commercialIssues = collectSubmittedCommercialLockIssues({
    currentAmount: existing.amount.toString(),
    currentDeliveryDays: existing.deliveryDays,
    nextAmount: input.amount,
    nextDeliveryDays: input.deliveryDays,
    amountProvided:
      input.amountProvided === true || input.amount !== undefined,
    deliveryDaysProvided:
      input.deliveryDaysProvided === true || input.deliveryDays !== undefined,
  });
  if (commercialIssues.length) {
    throw new OfferValidationError(commercialIssues);
  }

  const sanitizedDescription = sanitizeCommercialText(input.description.trim());

  const updated = await prisma.$transaction(async (tx) => {
    const { now, requestVersion, expiresAt } = await lockDecision(tx, existing, {
      expectedUpdatedAt: input.expectedOfferUpdatedAt,
    });
    const validUntil = checkSubmission(input, requestVersion, now, expiresAt);
    const revised = await tx.offer.updateMany({
      where: {
        id: existing.id,
        status: { in: [...AWAITING_RESPONSE_STATUSES] },
        isModerationHidden: false,
        ...ownerWhere,
        request: {
          deletedAt: null,
          isModerationHidden: false,
          categoryPausedAt: null, category: { isActive: true },
          AND: [publicRequestExpiryFilter()],
          status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
        },
      },
      data: {
        description: sanitizedDescription,
        validUntil,
        updatedAt: new Date(Math.max(now.getTime(), existing.updatedAt.getTime() + 1)),
        ...(input.title === undefined
          ? {}
          : { title: input.title.trim() || null }),
        // Text revision is a fresh signal for the buyer; commercial terms stay.
        status: "SUBMITTED",
        viewedAt: null,
      },
    });

    if (revised.count !== 1) {
      throw new OfferValidationError([OFFER_NO_LONGER_EDITABLE_MESSAGE]);
    }

    await tx.offerNegotiation.updateMany({
      where: { offerId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: now },
    });
    // One private buyer notice, with the terms it replaces. Keep the previous
    // text out of market price statistics and other suppliers' request history.
    const previous = [
      existing.title && sanitizeCommercialText(existing.title),
      sanitizeCommercialText(existing.description),
      "Geçerlilik · " + formatOfferValidity(existing.validUntil),
    ].filter(Boolean).join("\n");
    await createNotification({
      userId: existing.request.createdById,
      type: "NEW_OFFER",
      title: "Teklif güncellendi",
      message: "Önceki kapsam\n" + previous,
      actionUrl: `/panel/gelen-teklifler/${existing.requestId}?teklif=${existing.id}`,
      requestId: existing.requestId,
      offerId: existing.id,
      companyId: existing.companyId ?? undefined,
    }, tx);
    return tx.offer.findUniqueOrThrow({
      where: { id: existing.id },
      select: {
        id: true,
        requestId: true,
        amount: true,
        currency: true,
        status: true,
      },
    });
  });

  return updated;
}

export async function ensureOfferConversation(
  tx: Tx,
  input: {
    offerId: string;
    requestTitle: string;
    buyerUserId: string;
    supplierUserId: string;
    companyId?: string | null;
    now: Date;
  },
) {
  const existing = await tx.conversation.findUnique({
    where: { offerId: input.offerId },
    select: { id: true },
  });

  if (existing) {
    return existing;
  }

  try {
    return await tx.conversation.create({
      data: {
        offerId: input.offerId,
        title: input.requestTitle,
        lastMessageAt: input.now,
        participants: {
          create: [
            { userId: input.buyerUserId },
            { userId: input.supplierUserId },
            ...(input.companyId ? [{ companyId: input.companyId }] : []),
          ],
        },
      },
      select: { id: true },
    });
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      const again = await tx.conversation.findUnique({
        where: { offerId: input.offerId },
        select: { id: true },
      });
      if (again) return again;
    }
    throw error;
  }
}

export async function acceptOffer(
  userId: string,
  offerId: string,
  options?: Partial<OfferDecisionVersion> & { negotiationId?: string },
) {
  await assertSelectedCompanyWriteAccess(userId);
  const started = Date.now();

  // Idempotent replay: already accepted → return conversation for authorized parties
  const already = await prisma.offer.findFirst({
    where: {
      id: offerId,
      status: "ACCEPTED",
      isModerationHidden: false,
      request: { deletedAt: null, isModerationHidden: false },
    },
    select: {
      id: true,
      requestId: true,
      companyId: true,
      submittedById: true,
      amount: true,
      currency: true,
      conversation: { select: { id: true } },
      negotiations: { where: { status: "ACCEPTED" }, select: { id: true, amount: true }, take: 1 },
      dealOutcome: { select: { id: true } },
      request: { select: { createdById: true, companyId: true, status: true } },
    },
  });
  if (already?.conversation?.id) {
    await assertNegotiationWriteAccess(already, userId);
    const replaySide = await resolveNegotiationActorSide(already, userId);
    const selected = already.negotiations[0];
    if (!replaySide || selected?.id !== options?.negotiationId ||
        (!selected && replaySide !== "BUYER") || already.request.status === "CANCELLED") {
      throw new OfferValidationError(["Bu teklif için farklı bir karar kaydedilmiş. Güncel durumu kontrol edin."]);
    }
    const conversationId = already.conversation.id;
    // Repair only legacy incomplete accepts. Never reset a completed transaction.
    if (!already.dealOutcome && already.request.status === "OFFER_SELECTED") {
      await prisma.$transaction(async (tx) => {
        await lockRequest(tx, already.requestId);
        const active = await tx.request.findFirst({
          where: { id: already.requestId, status: "OFFER_SELECTED", deletedAt: null },
          select: { id: true },
        });
        if (!active) throw new OfferValidationError(["Talep kapatılmış."]);
        await createPendingDealOutcome({
          requestId: already.requestId, offerId, conversationId,
          buyerUserId: already.request.createdById, companyId: already.companyId,
          offerAmount: resolveOfferCommercialAmount({
            offerAmount: already.amount.toString(), acceptedNegotiationAmount: selected?.amount.toString(),
          }),
          currency: already.currency,
        }, tx);
      });
    }
    return { offer: already, conversationId };
  }

  const offer = await prisma.offer.findFirst({
    where: {
      id: offerId,
      status: { in: ["SUBMITTED", "VIEWED"] },
      isModerationHidden: false,
      request: {
        deletedAt: null,
        isModerationHidden: false,
      },
    },
    include: {
      request: {
        select: {
          id: true,
          title: true,
          createdById: true,
          companyId: true,
          // DW-2 koprusu: kategori + il (yalniz kanonik cozumleyiciden).
          city: true,
          category: { select: { slug: true } },
        },
      },
      priceObservations: offerCostObservation,
      submittedBy: { select: { id: true, name: true } },
      company: { select: { id: true, name: true } },
      conversation: { select: { id: true } },
    },
  });

  if (!offer) {
    throw new OfferValidationError(["Teklif bulunamadı veya kabul edilemez durumda."]);
  }

  await assertNegotiationWriteAccess(offer, userId);
  const actorSide = await resolveNegotiationActorSide(offer, userId);
  if (!actorSide) {
    throw new OfferValidationError(["Teklif bulunamadı veya kabul edilemez durumda."]);
  }

  if (!options?.negotiationId && actorSide !== "BUYER") {
    throw new OfferValidationError(["Orijinal teklifi yalnız talep sahibi kabul edebilir."]);
  }

  return prisma.$transaction(async (tx) => {
    const { now } = await lockDecision(tx, offer, options);
    await checkFullQuantity(tx, offer.requestId, readOfferCost(offer), true);
    let commercialAmount = Number(offer.amount);
    await expireElapsedOffers(tx, offer.requestId, now);

    if (options?.negotiationId) {
      const claimedNegotiation = await tx.offerNegotiation.updateMany({
        where: {
          id: options.negotiationId,
          offerId,
          status: "PENDING",
          proposedBySide: actorSide === "BUYER" ? "PROVIDER" : "BUYER",
        },
        data: { status: "ACCEPTED", respondedAt: now },
      });
      if (claimedNegotiation.count !== 1) {
        throw new OfferValidationError(["Karşı teklif artık beklenmiyor."]);
      }
      const acceptedNegotiation = await tx.offerNegotiation.findUniqueOrThrow({
        where: { id: options.negotiationId },
        select: { amount: true },
      });
      commercialAmount = resolveOfferCommercialAmount({
        offerAmount: offer.amount.toString(),
        acceptedNegotiationAmount: acceptedNegotiation.amount.toString(),
      });
    } else {
      await tx.offerNegotiation.updateMany({
        where: { offerId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
      });
    }

    // Atomic claim: only one accept can transition the request into OFFER_SELECTED.
    const claimedRequest = await tx.request.updateMany({
      where: {
        id: offer.requestId,
        createdById: offer.request.createdById,
        deletedAt: null,
        isModerationHidden: false,
        categoryPausedAt: null, category: { isActive: true },
        AND: [publicRequestExpiryFilter()],
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
      },
      data: { status: "OFFER_SELECTED" },
    });

    if (claimedRequest.count !== 1) {
      throw new OfferValidationError([
        "Bu talep için başka bir teklif zaten kabul edilmiş olabilir.",
      ]);
    }

    const acceptedRows = await tx.offer.updateMany({
      where: {
        id: offerId,
        requestId: offer.requestId,
        status: { in: ["SUBMITTED", "VIEWED"] },
        isModerationHidden: false,
      },
      data: {
        status: "ACCEPTED",
        acceptedAt: now,
      },
    });

    if (acceptedRows.count !== 1) {
      throw new OfferValidationError([
        "Teklif kabul edilemedi — eşzamanlı işlem veya geçersiz durum.",
      ]);
    }

    const accepted = await tx.offer.findUniqueOrThrow({
      where: { id: offerId },
    });

    const siblings = await tx.offer.findMany({
      where: {
        requestId: offer.requestId,
        id: { not: offerId },
        status: { in: ["SUBMITTED", "VIEWED"] },
      },
      select: {
        id: true,
        submittedById: true,
        companyId: true,
      },
    });

    if (siblings.length > 0) {
      await tx.offer.updateMany({
        where: {
          id: { in: siblings.map((s) => s.id) },
          status: { in: ["SUBMITTED", "VIEWED"] },
        },
        data: {
          status: "REJECTED",
          rejectedAt: now,
        },
      });
      await tx.offerNegotiation.updateMany({
        where: {
          offerId: { in: siblings.map((s) => s.id) },
          status: "PENDING",
        },
        data: { status: "CANCELLED", respondedAt: now },
      });
    }

    const conversation = await ensureOfferConversation(tx, {
      offerId: offer.id,
      requestTitle: offer.request.title,
      buyerUserId: offer.request.createdById,
      supplierUserId: offer.submittedById,
      companyId: offer.companyId,
      now,
    });

    await tx.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: now },
    });

    await tx.message.create({
      data: {
        conversationId: conversation.id,
        senderUserId: userId,
        type: "SYSTEM",
        content: `“${offer.request.title}” talebi için teklif kabul edildi. Bu sohbet bu talebe aittir.`,
      },
    });

    await createPendingDealOutcome({
      requestId: offer.requestId,
      offerId: offer.id,
      conversationId: conversation.id,
      buyerUserId: offer.request.createdById,
      companyId: offer.companyId,
      offerAmount: commercialAmount,
      currency: offer.currency,
    }, tx);

    return {
      offer: accepted,
      conversationId: conversation.id,
      siblingNotify: siblings,
      requestTitle: offer.request.title,
    };
  }).then(async (result) => {
    if (!options?.negotiationId) {
      try {
        await createNotification({
          userId: offer.submittedById,
          type: "OFFER_ACCEPTED",
          title: "Teklifiniz kabul edildi",
          message: `“${result.requestTitle}” talebi için teklifiniz kabul edildi. Mesajlaşma açıldı.`,
          actionUrl: `/panel/mesajlar/${result.conversationId}`,
          requestId: offer.requestId,
          offerId: offer.id,
          companyId: offer.companyId ?? undefined,
        });
      } catch {
        /* non-blocking */
      }
    }

    for (const sibling of result.siblingNotify) {
      try {
        await createNotification({
          userId: sibling.submittedById,
          type: "OFFER_REJECTED",
          title: "Teklifiniz seçilmedi",
          message: `“${result.requestTitle}” talebi için başka bir teklif kabul edildi.`,
          actionUrl: `/panel/teklifler`,
          requestId: offer.requestId,
          offerId: sibling.id,
          companyId: sibling.companyId ?? undefined,
        });
      } catch {
        /* non-blocking */
      }
    }
    try {
      await recordAcceptedOfferObservation(offer.id);
    } catch (observationError) {
      log.warn("provider.price.failed", {
        outcome: "failure",
        requestId: offer.requestId,
        context: {
          operation: "recordAcceptedOfferObservation",
          errorName:
            observationError instanceof Error
              ? observationError.name
              : "unknown",
        },
      });
    }

    trackProductEvent({
      eventName: ProductEventName.OFFER_ACCEPTED,
      actorType: "buyer",
      surface: "api.offers.accept",
      requestId: offer.requestId,
      companyId: offer.companyId ?? undefined,
      metadata: {
        offerId: offer.id,
        conversationId: result.conversationId,
        // DW-2 köprü alanları; il yalnız kanonik çözümleyiciden.
        categoryId: offer.request.category?.slug,
        provinceCode: resolveProvinceTelemetry(offer.request.city).provinceCode,
      },
    });
    trackProductEvent({
      eventName: ProductEventName.CONVERSATION_STARTED,
      actorType: "buyer",
      surface: "api.offers.accept",
      requestId: offer.requestId,
      companyId: offer.companyId ?? undefined,
      metadata: { conversationId: result.conversationId },
    });
    log.info("offer.accepted", {
      outcome: "success",
      durationMs: Date.now() - started,
      requestId: offer.requestId,
      userId,
      companyId: offer.companyId ?? undefined,
      context: {
        offerId: offer.id,
        conversationId: result.conversationId,
      },
    });
    log.info("conversation.created", {
      outcome: "success",
      requestId: offer.requestId,
      context: { conversationId: result.conversationId, offerId: offer.id },
    });

    return result;
  });
}

/**
 * Legacy chat-based "pazarlık" — retired from the product journey.
 * Canonical path: OfferNegotiation (karşı teklif turları) → ACCEPTED → Conversation.
 * Kept as a hard reject so old clients cannot open pre-accept chat.
 */
export async function negotiateOffer(): Promise<{ conversationId: string }> {
  throw new OfferValidationError([LEGACY_CHAT_NEGOTIATE_CLOSED_MESSAGE]);
}

export async function rejectOffer(
  userId: string,
  offerId: string,
  options?: Partial<OfferDecisionVersion>,
) {
  await assertSelectedCompanyWriteAccess(userId);
  const offer = await prisma.offer.findFirst({
    where: {
      id: offerId,
      status: { in: ["SUBMITTED", "VIEWED"] },
      isModerationHidden: false,
      request: { createdById: userId, deletedAt: null, isModerationHidden: false },
    },
    include: {
      request: { select: { id: true, title: true, companyId: true } },
    },
  });

  if (!offer) {
    throw new OfferValidationError(["Teklif bulunamadı."]);
  }

  await assertCompanyWriteAccess(userId, offer.request.companyId);
  const updated = await prisma.$transaction(async (tx) => {
    const { now } = await lockDecision(tx, offer, options);
    const rows = await tx.offer.updateMany({
      where: {
        id: offerId,
        status: { in: ["SUBMITTED", "VIEWED"] },
        isModerationHidden: false,
        request: { createdById: userId, deletedAt: null, isModerationHidden: false },
      },
      data: {
        status: "REJECTED",
        rejectedAt: now,
      },
    });
    if (rows.count !== 1) {
      throw new OfferValidationError(["Teklif bulunamadı veya artık reddedilemez."]);
    }
    await tx.offerNegotiation.updateMany({
      where: { offerId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: now },
    });
    return tx.offer.findUniqueOrThrow({ where: { id: offerId } });
  });

  await createNotification({
    userId: offer.submittedById,
    type: "OFFER_REJECTED",
    title: "Teklifiniz reddedildi",
    message: `“${offer.request.title}” talebi için teklifiniz reddedildi.`,
    actionUrl: `/panel/teklifler`,
    requestId: offer.requestId,
    offerId: offer.id,
  });

  return updated;
}
