import "server-only";

import { prisma } from "@/lib/prisma";
import { UNRESOLVED_CATEGORY_SLUG } from "@/lib/request/raw-input";

/** Firmanın seçebildiği kadar: en çok on iki kategori. */
export const SERVICE_CATEGORY_LIMIT = 12;

/**
 * FİRMASI OLMAYAN HESABIN HİZMET KATEGORİLERİ (kurucu, 2026-12-03: "normal Pro
 * olup firma olmayanlarda da çıksın"). Firmadaki CompanyCategory'nin hesap
 * karşılığıdır: Talepler sayfasındaki "Size uygun" sekmesi bunlarla açılır ve
 * akıllı eşleştirme bunları okur. Tablo `UserServiceCategory` ham SQL ile
 * okunur ve yazılır; istemci tipleri derlemede üretilir.
 */
export async function readServiceCategorySlugs(userId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ slug: string }>>`
    SELECT c."slug" FROM "UserServiceCategory" u
    JOIN "Category" c ON c."id" = u."categoryId"
    WHERE u."userId" = ${userId} AND c."isActive" = true
    ORDER BY c."sortOrder" ASC, c."name" ASC`;
  return rows.map((row) => row.slug);
}

/** Seçimin tamamını yazar: gelmeyen kategori silinir. Yalnız etkin kategoriler kabul edilir. */
export async function saveServiceCategories(userId: string, slugs: string[]): Promise<string[]> {
  const wanted = [...new Set(slugs.filter((slug) => slug && slug !== UNRESOLVED_CATEGORY_SLUG))].slice(0, SERVICE_CATEGORY_LIMIT);
  const categories = wanted.length
    ? await prisma.category.findMany({ where: { slug: { in: wanted }, isActive: true }, select: { id: true, slug: true } })
    : [];
  const ids = categories.map((category) => category.id);
  await prisma.$transaction([
    prisma.$executeRaw`DELETE FROM "UserServiceCategory" WHERE "userId" = ${userId} AND NOT ("categoryId" = ANY(${ids}::text[]))`,
    ...ids.map(
      (categoryId) => prisma.$executeRaw`
        INSERT INTO "UserServiceCategory" ("userId", "categoryId", "createdAt")
        VALUES (${userId}, ${categoryId}, now())
        ON CONFLICT ("userId", "categoryId") DO NOTHING`,
    ),
  ]);
  return categories.map((category) => category.slug);
}
