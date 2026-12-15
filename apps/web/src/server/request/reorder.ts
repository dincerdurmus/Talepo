import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import { BILATERAL_COMPLETED_WHERE } from "@/lib/offer/deal-completion";
import { REVIEW_CATEGORY_WHERE } from "@/lib/request/review-correction";
import { prisma } from "@/lib/prisma";
import { getCategoryById, resolveCategoryQuestionContract } from "@/lib/request-category-engine";
import { parseDiscoveryProjection, projectionAuthorityOf } from "@/lib/discovery/validate-filter";
import { mayCloseQuestion } from "@/lib/request-composer/answer-authority";
import { resolveTaxonomyAlias } from "@/lib/taxonomy/registry";
import {
  nextReorderDate, reorderInterval, reusableFields, REMINDER_SCOPE,
  type ReorderField, type ReorderInterval, type SavedPurchase,
} from "@/lib/request/reorder";
import { ownerCanWrite, recoveryCompanies, recoveryRequest } from "./no-offer-recovery";
import { publicRequestWhere } from "./public-visibility";

// User-scoped references in the existing unique (userId, scope, key) store.
// Memory stores selected keys and a change detector, never request text or prices.
export const MEMORY_SCOPE = "request.reorder.memory.v1";
const DRAFT_SCOPE = "request.reorder.draft.v1";
const SOURCE_SCOPE = "request.reorder.source.v1";

export class ReorderError extends Error {
  constructor(message = "Talep bu çalışma alanında kullanılamıyor.") {
    super(message);
  }
}

export type BuyerWorkspace = { userId: string; companyId: string | null };

function ownedBy({ userId, companyId }: BuyerWorkspace): Prisma.RequestWhereInput {
  return {
    createdById: userId, companyId, deletedAt: null, isModerationHidden: false,
    categoryPausedAt: null, category: REVIEW_CATEGORY_WHERE,
    createdBy: { status: "ACTIVE", deletedAt: null },
    ...(companyId && { company: { deletedAt: null, members: { some: {
      userId, status: "ACTIVE", role: { in: [...COMPANY_STORED_WRITE_ROLES] },
    } } } }),
  };
}

const sourceSelect = {
  id: true, categoryId: true, formId: true, requestNumber: true, discoveryProjection: true,
  category: { select: { slug: true } },
  fieldValues: {
    where: { field: { isActive: true, form: { isActive: true } } },
    orderBy: { field: { sortOrder: "asc" } },
    select: {
      fieldId: true, textValue: true, numberValue: true, dateValue: true,
      booleanValue: true, jsonValue: true,
      field: { select: { key: true, isActive: true, formId: true, form: { select: { categoryId: true } } } },
    },
  },
} satisfies Prisma.RequestSelect;

type Source = Prisma.RequestGetPayload<{ select: typeof sourceSelect }>;

function technicalRows(source: Source) {
  return source.fieldValues.filter(({ field }) =>
    field.formId === source.formId && field.form.categoryId === source.categoryId);
}

// Product questions are not always form rows. For those selections, derive
// the new draft exclusively from application-owned names and choice labels.
// Never copy arbitrary text from an old projection into a new request.
function reorderChoices(source: Source) {
  const fields = reusableFields(technicalRows(source));
  const projection = parseDiscoveryProjection(source.discoveryProjection);
  const categoryId = source.category.slug;
  if (!projection || categoryId !== projection.categoryId) return fields;
  const selected = (key: string) => {
    const value = projection.attributes?.[key];
    return typeof value === "string" && value.length <= 64 &&
      mayCloseQuestion(projectionAuthorityOf(projection, key, "attributes"))
      ? value.trim().toLocaleLowerCase("tr-TR") : "";
  };
  const productType = selected("productType");
  if (!productType) return fields;
  const contract = resolveCategoryQuestionContract({ categoryId, productType });
  const matches = (name: string) => name.toLocaleLowerCase("tr-TR") === productType;
  const hit = resolveTaxonomyAlias(productType, categoryId);
  const catalogName = hit?.node.categoryId === categoryId && hit.node.status === "active" &&
    ["PRODUCT_TYPE", "SERVICE_TYPE", "COMMODITY_TYPE"].includes(hit.node.nodeType) &&
    (!hit.ambiguous || hit.canonicalNameUnambiguous)
    ? [hit.node.canonicalName, ...hit.node.aliases].find(matches) : undefined;
  const name = contract?.whenProductTypes?.find(matches) ?? catalogName;
  if (!name) return fields;
  if (!fields.some((f) => f.key === "productName" || f.key === "productType")) {
    fields.unshift({ key: "productName", label: "Ürün", value: name });
  }
  if (categoryId === "printing") {
    for (const question of contract?.questions ?? []) {
      const key = question.fieldKey;
      if (!["bagPrint", "boxPrintCoverage"].includes(key) || fields.some((f) => f.key === key)) continue;
      const value = selected(key);
      const choice = question.quickChoices?.find((c) => c.value.toLocaleLowerCase("tr-TR") === value);
      if (choice) fields.push({ key, label: question.summaryLabel, value: choice.label });
    }
  }
  return fields;
}

function draftName(fields: ReorderField[], fallback: string) {
  const product = fields.find((f) => f.key === "productName" || f.key === "productType")?.value || fallback;
  const print = fields.find((f) => f.key === "boxPrintCoverage" || f.key === "bagPrint")?.value;
  const style = print?.replace(/ baskı$/u, "");
  const phrase = !style ? product : (style === "Baskısız" ? style : style + " baskılı") + " " + product;
  return phrase.charAt(0).toLocaleUpperCase("tr-TR") + phrase.slice(1);
}

function categoryName(source: Source) {
  return getCategoryById(source.category.slug)?.label || "Talep";
}

function selectionSignature(fields: ReorderField[]) {
  const ordered = [...fields].sort((a, b) => a.key.localeCompare(b.key));
  const digest = createHash("sha256").update(JSON.stringify(ordered)).digest("hex");
  return ordered.map((f) => f.key).join(",") + ":" + digest;
}

function savedSelection(fields: ReorderField[], resourceId?: string) {
  if (!resourceId) return [];
  const keys = new Set(resourceId.split(":")[0].split(","));
  const selected = fields.filter((f) => keys.has(f.key));
  return selectionSignature(selected) === resourceId ? selected : [];
}

function settingsWhere(userId: string) {
  return { userId, scope: { in: [MEMORY_SCOPE, REMINDER_SCOPE] } };
}

export async function loadSavedPurchases(owner: BuyerWorkspace): Promise<SavedPurchase[]> {
  const settings = await prisma.idempotencyRecord.findMany({
    where: settingsWhere(owner.userId),
    orderBy: { createdAt: "desc" },
    select: { scope: true, key: true, resourceId: true },
  });
  if (!settings.length) return [];
  const sources = await prisma.request.findMany({
    where: { ...ownedBy(owner), id: { in: settings.map((s) => s.key) }, status: "COMPLETED" },
    select: sourceSelect,
  });
  const byId = new Map(sources.map((source) => [source.id, source]));
  const purchases: SavedPurchase[] = [];
  for (const requestId of new Set(settings.map((s) => s.key))) {
    const source = byId.get(requestId);
    if (!source) continue;
    const memory = settings.find((s) => s.scope === MEMORY_SCOPE && s.key === requestId);
    const reminder = settings.find((s) => s.scope === REMINDER_SCOPE && s.key === requestId);
    purchases.push({
      requestId, name: [categoryName(source), source.requestNumber && "#" + source.requestNumber].filter(Boolean).join(" · "),
      fields: savedSelection(reorderChoices(source), memory?.resourceId),
      saved: Boolean(memory), days: reorderInterval(reminder?.resourceId),
    });
  }
  return purchases;
}

export async function loadReorderSettings(owner: BuyerWorkspace, requestId: string) {
  const source = await prisma.request.findFirst({
    where: { ...ownedBy(owner), id: requestId, status: "COMPLETED" }, select: sourceSelect,
  });
  if (!source) return null;
  const records = await prisma.idempotencyRecord.findMany({
    where: { ...settingsWhere(owner.userId), key: requestId },
  });
  const memory = records.find((s) => s.scope === MEMORY_SCOPE);
  const reminder = records.find((s) => s.scope === REMINDER_SCOPE);
  const fields = reorderChoices(source);
  const days = reorderInterval(reminder?.resourceId);
  return {
    requestId, fields, days, saved: Boolean(memory),
    savedKeys: savedSelection(fields, memory?.resourceId).map((f) => f.key),
    next: reminder && days ? nextReorderDate(reminder.createdAt, days).toISOString() : null,
  };
}

type Change =
  | { action: "save" | "repeat" | "use"; keys: string[] }
  | { action: "forget" | "cancel" }
  | { action: "remind"; days: ReorderInterval };

export async function changeReorder(
  owner: BuyerWorkspace, requestId: string, change: Change, idempotencyKey?: string | null,
): Promise<{ draftId?: string }> {
  const { userId, companyId } = owner;
  const memory = { userId, scope: MEMORY_SCOPE, key: requestId };
  const reminder = { userId, scope: REMINDER_SCOPE, key: requestId };
  // A buyer can revoke their own settings even after a source is archived.
  if (change.action === "forget" || change.action === "cancel") {
    await prisma.idempotencyRecord.deleteMany({ where: change.action === "forget" ? memory : reminder });
    return {};
  }
  return prisma.$transaction(async (tx) => {
    // Serialize retries, opt-ins and cadence updates for this source only.
    await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${requestId} AND "createdById" = ${userId} FOR UPDATE`;
    const source = await tx.request.findFirst({
      where: { ...ownedBy(owner), id: requestId, status: "COMPLETED" }, select: sourceSelect,
    });
    if (!source) throw new ReorderError();
    if (change.action === "remind") {
      if (!reorderInterval(change.days)) throw new ReorderError();
      const previous = await tx.idempotencyRecord.findUnique({ where: { userId_scope_key: reminder } });
      if (previous?.resourceId === String(change.days)) return {};
      await tx.idempotencyRecord.deleteMany({ where: reminder });
      await tx.idempotencyRecord.create({ data: { ...reminder, resourceId: String(change.days) } });
      return {};
    }
    if (!("keys" in change)) throw new ReorderError();
    const rows = technicalRows(source);
    const fields = reorderChoices(source).filter((f) => change.keys.includes(f.key));
    if (fields.length !== change.keys.length || (!fields.length && change.action !== "repeat")) {
      throw new ReorderError("Seçili özellikler değişti. Talebi yenileyip tekrar seçin.");
    }
    if (change.action === "save") {
      const resourceId = selectionSignature(fields);
      await tx.idempotencyRecord.upsert({
        where: { userId_scope_key: memory }, create: { ...memory, resourceId }, update: { resourceId },
      });
      return {};
    }
    if (change.action === "use") {
      const saved = await tx.idempotencyRecord.findUnique({ where: { userId_scope_key: memory } });
      if (saved?.resourceId !== selectionSignature(fields)) {
        throw new ReorderError("Maira tercihlerin değişti. Sayfayı yenileyip tekrar seç.");
      }
    }
    if (!idempotencyKey) throw new ReorderError("Taslak anahtarı eksik. Sayfayı yenileyin.");
    const key = createHash("sha256").update(JSON.stringify([requestId, change.action, idempotencyKey])).digest("hex");
    const draft = { userId, scope: DRAFT_SCOPE, key };
    const existing = await tx.idempotencyRecord.findUnique({ where: { userId_scope_key: draft } });
    if (existing) {
      const prior = await tx.request.findFirst({
        where: { ...ownedBy(owner), id: existing.resourceId, status: "DRAFT" }, select: { id: true },
      });
      if (!prior) throw new ReorderError("Bu taslak daha önce işlendi. Taleplerim sayfasını kontrol edin.");
      return { draftId: prior.id };
    }
    // Build fresh. Never copy user prose, contact information, source prices,
    // deadlines, old AI metadata, location, attachments, supplier or urgency.
    const name = draftName(fields, categoryName(source));
    const created = await tx.request.create({
      data: {
        createdById: userId, companyId, categoryId: source.categoryId,
        formId: fields.length ? source.formId : null,
        title: name, description: name, status: "DRAFT",
        fieldValues: { create: fields.flatMap((field) => {
          const row = rows.find((candidate) => candidate.field.key === field.key);
          if (!row) return []; // Catalog choices are already in the new title.
          return row.numberValue != null
            ? { fieldId: row.fieldId, numberValue: row.numberValue }
            : { fieldId: row.fieldId, textValue: field.value };
        }) },
      },
      select: { id: true },
    });
    await tx.idempotencyRecord.createMany({ data: [
      { ...draft, resourceId: created.id },
      { userId, scope: SOURCE_SCOPE, key: created.id, resourceId: requestId },
    ] });
    return { draftId: created.id };
  });
}

export async function previousPurchase(owner: BuyerWorkspace, requestId: string, requirePublished = false) {
  const link = await prisma.idempotencyRecord.findUnique({
    where: { userId_scope_key: { userId: owner.userId, scope: SOURCE_SCOPE, key: requestId } },
    select: { resourceId: true },
  });
  if (!link) return null;
  const request = await prisma.request.findFirst({
    where: { ...ownedBy(owner), id: requestId, ...(requirePublished ? publicRequestWhere() : {}) },
    select: { categoryId: true },
  });
  if (!request) return null;
  return prisma.dealOutcome.findFirst({
    where: {
      buyerUserId: owner.userId, requestId: link.resourceId, ...BILATERAL_COMPLETED_WHERE,
      request: { ...ownedBy(owner), categoryId: request.categoryId, status: "COMPLETED" },
      offer: { requestId: link.resourceId, status: "ACCEPTED", isModerationHidden: false },
    },
    orderBy: { completedAt: "desc" },
    select: {
      requestId: true, completedAt: true, agreedPrice: true, currency: true,
      company: { select: { id: true, name: true, deletedAt: true } },
      offer: { select: { companyId: true } },
    },
  });
}


export async function canInvitePreviousSupplier(userId: string, requestId: string, companyId: string) {
  const now = new Date();
  const request = await recoveryRequest(prisma, requestId, now, {
    ownerId: userId, preferredCompanyId: companyId,
  });
  if (!request || !await ownerCanWrite(prisma, request)) return false;
  return (await recoveryCompanies(prisma, request, now, { companyId })).length > 0;
}
