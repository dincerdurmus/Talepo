import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@/generated/prisma/client";
import { restoreInvalidatedOfferBonuses } from "@/lib/membership/billable-offer";
import { getBuiltInCategoryById } from "@/lib/request-category-engine";
import { appendUserNote, splitUserNote } from "@/lib/request/user-note";
import { mapFieldValue, restoredFieldAnswers, type StoredFieldValueRow } from "./mapper";
import type { CreateRequestInput } from "./request-schema";

export class RequestEditConflict extends Error {
  constructor(readonly code: "STALE_REQUEST" | "CONFIRM_OFFER_EXPIRY", message: string, readonly offerVersion?: string) {
    super(message);
  }
}

type RequestTerms = {
  title: string;
  description: string;
  professionalDescription: string | null;
  rawInput: string | null;
  fieldValues: (Omit<StoredFieldValueRow, "key"> & { field: { key: string } })[];
};

// Compare the published text and persisted answers, never AI score or field order.
export function revisedTerms(existing: RequestTerms, input: CreateRequestInput, clearUserNote: boolean) {
  const oldDescription = splitUserNote(existing.description);
  const oldSummary = splitUserNote(existing.professionalDescription);
  const oldNote = oldDescription.note || oldSummary.note;
  const description = splitUserNote(input.description);
  const summary = splitUserNote(input.professionalDescription);
  const note = description.note || summary.note || (clearUserNote ? "" : oldNote);

  const before = restoredFieldAnswers(existing.fieldValues.map((row) => ({ ...row, key: row.field.key })));
  const after = restoredFieldAnswers(input.fields.map((field) => ({ key: field.key, ...mapFieldValue(field) })));
  // Never echo buyer-supplied keys, labels or values in the seller notice.
  const labels = new Map<string, string>([
    ["quantity", "Miktar"], ["unit", "Birim"], ["quantityUnit", "Birim"],
    ["delivery", "Teslim süresi"], ["neighborhoods", "Mahalle"],
  ]);
  const fields = getBuiltInCategoryById(input.category.slug)?.fields ?? [];
  const changes = new Set<string>();
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (["title", "budget", "city"].includes(key) || isDeepStrictEqual(before[key], after[key])) continue;
    changes.add(labels.get(key) ?? fields.find((field) => field.key === key)?.label ?? "Ürün özellikleri");
  }
  const text = (value: string) => value.trim().replace(/\s+/gu, " ");
  const summaryBody = summary.body || (description.body === oldDescription.body && oldSummary.body) || description.body;
  if (note !== oldNote) changes.add("Alıcının notu");
  if (text(input.title) !== text(existing.title)) changes.add("Başlık");
  if (text(description.body) !== text(oldDescription.body) ||
      text(summaryBody) !== text(oldSummary.body || oldDescription.body) ||
      (input.rawInput !== undefined && text(input.rawInput) !== text(existing.rawInput ?? oldDescription.body))) {
    changes.add("Açıklama");
  }
  return {
    description: appendUserNote(description.body, note),
    professionalDescription: appendUserNote(summaryBody, note),
    deliveryChanged: !isDeepStrictEqual(before.delivery, after.delivery),
    changes,
  };
}

/** Called under the request row lock, in the same transaction as the new terms. */
export async function expirePreviousOffers(
  tx: Prisma.TransactionClient, requestId: string, title: string, confirmedVersion?: string,
  changedLabels: readonly string[] = [],
) {
  const now = new Date();
  // A quote can arrive or a counter can change while the buyer reads the
  // confirmation prompt, without changing the request's own updatedAt.
  const open = await tx.offer.findMany({
    where: {
      requestId, status: { in: ["SUBMITTED", "VIEWED"] }, isModerationHidden: false,
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    select: {
      id: true, updatedAt: true,
      negotiations: { where: { status: "PENDING" }, select: { id: true } },
    },
    orderBy: { id: "asc" },
  });
  if (open.length) {
    const version = createHash("sha256").update(JSON.stringify([title, changedLabels, open])).digest("hex");
    if (confirmedVersion && version !== confirmedVersion) {
      throw new RequestEditConflict("STALE_REQUEST", "Bu sırada teklifler değişti. Değişiklikleriniz kaydedilmedi. Güncel talebi ve teklifleri kontrol edin.");
    }
    if (!confirmedVersion) {
      throw new RequestEditConflict("CONFIRM_OFFER_EXPIRY",
        `Koşulları değiştirirseniz mevcut ${open.length} teklif geçersiz olacak ve bekleyen pazarlıklar kapanacak. Satıcılara yeniden teklif verebileceklerini bildireceğiz. Kaydetmek istiyor musunuz?`, version);
    }
  }
  const changed = await tx.offer.updateManyAndReturn({
    where: { requestId, status: { in: ["SUBMITTED", "VIEWED"] } },
    data: { status: "EXPIRED", expiredAt: now },
    select: { id: true, submittedById: true, companyId: true, validUntil: true, isModerationHidden: true },
  });
  if (!changed.length) return [];
  const current = changed.filter((offer) => !offer.validUntil || offer.validUntil > now);
  const visible = current.filter((offer) => !offer.isModerationHidden);
  await tx.offerNegotiation.updateMany({
    where: { offerId: { in: changed.map((offer) => offer.id) }, status: "PENDING" },
    data: { status: "CANCELLED", respondedAt: now },
  });
  await restoreInvalidatedOfferBonuses(tx, current);
  const sellers = new Map(visible.map((offer) => [offer.submittedById, offer]));
  if (sellers.size) {
    const details = changedLabels.length ? `Değişen alanlar: ${changedLabels.join(", ")}. ` : "";
    await tx.notification.createMany({
      data: [...sellers.values()].map((offer) => ({
        requestId, offerId: offer.id, companyId: offer.companyId, userId: offer.submittedById,
        type: "GENERAL" as const, title: "Talep koşulları değişti",
        message: `${details}Önceki teklifiniz artık geçerli değil. Güncel koşulları inceleyip yeniden teklif verebilirsiniz.`,
        actionUrl: `/panel/talepler/${requestId}`,
      })),
    });
  }
  return [...sellers.keys()];
}
