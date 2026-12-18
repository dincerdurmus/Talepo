import "server-only";

import { displayRequestFieldValue } from "@/lib/field-display";
import { stripContactInfo } from "@/lib/membership/contact-filter";
import { splitEditorialRequestDescription } from "@/lib/panel/editorial-request-description";
import { prisma } from "@/lib/prisma";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";

/** Firmaya gösterilmeyen ya da modele gitmemesi gereken alanlar (bütçe fiyat ima eder). */
const HIDDEN_FIELDS = /^(?:budget|budgetMin|budgetMax|title|city|district|quantity|contact.*)$/u;

export type SupplierVisibleRequest = {
  id: string;
  createdById: string;
  visibleToSuppliersAt?: Date | null;
  title: string;
  /** Alıcının kendi cümlesi; yoksa açıklama. İletişim bilgisi çıkarılmış. */
  buyerSentence: string;
  /** Açıklamanın gövdesi, "teklifte beklenenler" cümlesi hariç. İletişim bilgisi çıkarılmış. */
  description: string;
  categoryName: string;
  place: string | null;
  quantity: string | null;
  expectations: string | null;
  fields: Array<{ label: string; value: string }>;
};

/** Firmanın görebildiği talep koşulu; yapay zekâ araçlarının hepsi bunu kullanır. */
export function supplierVisibleRequestWhere() {
  return {
    deletedAt: null,
    isModerationHidden: false,
    categoryPausedAt: null,
    category: { isActive: true },
    AND: [publicRequestExpiryFilter()],
    status: { in: ["PUBLISHED" as const, "RECEIVING_OFFERS" as const, "OFFER_SELECTED" as const, "IN_PROGRESS" as const] },
  };
}

/**
 * PRO YAPAY ZEKÂ ARAÇLARININ TALEBİ OKUDUĞU TEK YER (2026-12-03).
 *
 * Talep sunucuda, firmanın görebildiği koşulla okunur; istemcinin gönderdiği
 * metne güvenilmez. Bütçe ve iletişim alanları modele hiç gitmez. Eski
 * taleplerin saklanan cümlesinde iletişim bilgisi kalmış olabilir
 * (sunucudaki temizlik 2026-12-02'de geldi); bu yüzden metin burada da
 * temizlenir. Teklif taslağı ve talep özeti aynı okumayı kullanır.
 */
export async function readSupplierVisibleRequest(requestId: string): Promise<SupplierVisibleRequest | null> {
  const found = await prisma.request.findFirst({
    where: { id: requestId, ...supplierVisibleRequestWhere() },
    select: {
      id: true,
      createdById: true,
      visibleToSuppliersAt: true,
      title: true,
      description: true,
      rawInput: true,
      city: true,
      district: true,
      category: { select: { name: true } },
      fieldValues: {
        orderBy: { field: { sortOrder: "asc" } },
        select: {
          textValue: true,
          numberValue: true,
          booleanValue: true,
          dateValue: true,
          jsonValue: true,
          field: { select: { key: true, label: true, options: true } },
        },
      },
    },
  });
  if (!found) return null;

  const editorial = splitEditorialRequestDescription(found.description);
  const quantity = found.fieldValues.find((value) => value.field.key === "quantity");
  return {
    id: found.id,
    createdById: found.createdById,
    visibleToSuppliersAt: found.visibleToSuppliersAt,
    title: stripContactInfo(found.title),
    buyerSentence: stripContactInfo(found.rawInput?.trim() || found.description),
    description: stripContactInfo([editorial.lead, editorial.body, ...editorial.textCriteria].filter(Boolean).join("\n")),
    categoryName: found.category.name,
    place: [found.district, found.city].filter(Boolean).join(", ") || null,
    quantity: quantity ? displayRequestFieldValue(quantity) : null,
    expectations: editorial.expectations,
    fields: found.fieldValues
      .filter((value) => !HIDDEN_FIELDS.test(value.field.key))
      .map((value) => ({ label: value.field.label, value: stripContactInfo(displayRequestFieldValue(value)) }))
      .filter((field) => field.value.trim()),
  };
}
