import "server-only";

import { stripContactInfo } from "@/lib/membership/contact-filter";
import { prisma } from "@/lib/prisma";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

import { supplierVisibleRequestWhere } from "./request-facts";
import {
  canRankWith,
  fitProfileHash,
  fitRequestHash,
  writeFitsWith,
  SMART_MATCH_BATCH,
  type Fit,
  type FitProfile,
} from "./smart-match-core";

/**
 * Uyumun sahibi: firma çalışma alanında firma, firması olmayan hesapta kişi
 * (kurucu, 2026-12-03: "normal Pro olup firma olmayanlarda da çıksın").
 * Firma uyumları `CompanyRequestFit`, kişi uyumları `UserRequestFit` tablosunda.
 */
export type FitOwner = { kind: "company"; id: string } | { kind: "user"; id: string };

export type OwnerFitProfile = { profile: FitProfile; profileHash: string; rankable: boolean };

const keywordsOf = (rules: Array<{ keywords: string | null }>) =>
  [
    ...new Set(
      rules
        .flatMap((rule) => (rule.keywords ?? "").split(/[,;|]+/u))
        .map((keyword) => keyword.trim().toLocaleLowerCase("tr"))
        .filter((keyword) => keyword.length >= 3),
    ),
  ].sort();

const finish = (profile: FitProfile): OwnerFitProfile => ({
  profile,
  profileHash: fitProfileHash(profile),
  rankable: canRankWith(profile),
});

/**
 * Uyum profili: sahibin kendi yazdığı metin (firma tanıtımı ya da Hakkımda),
 * seçtiği hizmet kategorileri, uyarılarındaki takip kelimeleri ve şehri.
 * Telefon, e-posta, vergi ve adres okunmaz. Profil değişince imza değişir ve
 * uyumlar yeniden hesaplanır.
 */
export async function loadFitProfile(owner: FitOwner): Promise<OwnerFitProfile | null> {
  if (owner.kind === "company") {
    const company = await prisma.company.findFirst({
      where: { id: owner.id, deletedAt: null },
      select: {
        name: true,
        description: true,
        city: true,
        categories: { select: { category: { select: { name: true } } } },
        alertRules: { where: { isActive: true, ownerType: "COMPANY" }, take: 50, select: { keywords: true } },
      },
    });
    if (!company) return null;
    return finish({
      companyName: company.name,
      description: stripContactInfo(company.description?.trim() ?? ""),
      categoryNames: company.categories.map((row) => row.category.name).sort(),
      keywords: keywordsOf(company.alertRules),
      city: company.city ?? null,
    });
  }

  const person = await prisma.user.findUnique({
    where: { id: owner.id },
    select: {
      name: true,
      biography: true,
      city: true,
      alertRules: { where: { isActive: true, ownerType: "USER" }, take: 50, select: { keywords: true } },
    },
  });
  if (!person) return null;
  const categories = await prisma.$queryRaw<Array<{ name: string }>>`
    SELECT c."name" FROM "UserServiceCategory" u JOIN "Category" c ON c."id" = u."categoryId"
    WHERE u."userId" = ${owner.id} AND c."isActive" = true`;
  return finish({
    companyName: person.name ?? "",
    description: stripContactInfo(person.biography?.trim() ?? ""),
    categoryNames: categories.map((row) => row.name).sort(),
    keywords: keywordsOf(person.alertRules),
    city: person.city ?? null,
  });
}

type StoredFit = { requestId: string; score: number; reason: string; profileHash: string; requestHash: string };

async function readStoredFits(owner: FitOwner, ids: string[]): Promise<StoredFit[]> {
  if (owner.kind === "company") {
    return prisma.$queryRaw<StoredFit[]>`
      SELECT "requestId", "score", "reason", "profileHash", "requestHash" FROM "CompanyRequestFit"
      WHERE "companyId" = ${owner.id} AND "requestId" = ANY(${ids}::text[])`;
  }
  return prisma.$queryRaw<StoredFit[]>`
    SELECT "requestId", "score", "reason", "profileHash", "requestHash" FROM "UserRequestFit"
    WHERE "userId" = ${owner.id} AND "requestId" = ANY(${ids}::text[])`;
}

async function storeFit(owner: FitOwner, requestId: string, fit: Fit, profileHash: string, requestHash: string) {
  if (owner.kind === "company") {
    await prisma.$executeRaw`
      INSERT INTO "CompanyRequestFit" ("companyId", "requestId", "score", "reason", "profileHash", "requestHash", "writtenAt")
      VALUES (${owner.id}, ${requestId}, ${fit.score}, ${fit.reason}, ${profileHash}, ${requestHash}, now())
      ON CONFLICT ("companyId", "requestId") DO UPDATE
        SET "score" = EXCLUDED."score", "reason" = EXCLUDED."reason", "profileHash" = EXCLUDED."profileHash",
            "requestHash" = EXCLUDED."requestHash", "writtenAt" = EXCLUDED."writtenAt"`;
    return;
  }
  await prisma.$executeRaw`
    INSERT INTO "UserRequestFit" ("userId", "requestId", "score", "reason", "profileHash", "requestHash", "writtenAt")
    VALUES (${owner.id}, ${requestId}, ${fit.score}, ${fit.reason}, ${profileHash}, ${requestHash}, now())
    ON CONFLICT ("userId", "requestId") DO UPDATE
      SET "score" = EXCLUDED."score", "reason" = EXCLUDED."reason", "profileHash" = EXCLUDED."profileHash",
          "requestHash" = EXCLUDED."requestHash", "writtenAt" = EXCLUDED."writtenAt"`;
}

/** Saklanan uyumlardan yalnız sahibin bugünkü profiline ve talebin bugünkü hâline uyanlar döner. */
export async function readFreshFits(
  owner: FitOwner,
  profileHash: string,
  rows: ReadonlyArray<{ id: string; title: string; description: string }>,
): Promise<Map<string, Fit>> {
  const fits = new Map<string, Fit>();
  if (rows.length === 0) return fits;
  const stored = await readStoredFits(owner, rows.map((row) => row.id));
  const byId = new Map(stored.map((row) => [row.requestId, row]));
  for (const row of rows) {
    const hit = byId.get(row.id);
    if (hit && hit.profileHash === profileHash && hit.requestHash === fitRequestHash(row)) {
      fits.set(row.id, { score: Number(hit.score), reason: hit.reason });
    }
  }
  return fits;
}

/**
 * Eksik uyumları hesaplar ve saklar (aylık haktan DÜŞMEZ). Yalnız firmanın ya
 * da kişinin görebildiği talepler okunur; kendi talebi hesaplanmaz. Döner:
 * yazılan uyum sayısı.
 */
export async function computeMissingFits(owner: FitOwner, viewerUserId: string, requestIds: string[]): Promise<number> {
  const loaded = await loadFitProfile(owner);
  if (!loaded || !loaded.rankable) return 0;
  const rows = await prisma.request.findMany({
    where: {
      id: { in: requestIds.slice(0, SMART_MATCH_BATCH * 2) },
      ...supplierVisibleRequestWhere(),
      createdById: { not: viewerUserId },
      ...(owner.kind === "company" ? { OR: [{ companyId: null }, { companyId: { not: owner.id } }] } : {}),
    },
    select: { id: true, title: true, description: true, rawInput: true, city: true, category: { select: { name: true } } },
  });
  const fresh = await readFreshFits(owner, loaded.profileHash, rows);
  const missing = rows.filter((row) => !fresh.has(row.id));
  let written = 0;
  for (let start = 0; start < missing.length; start += SMART_MATCH_BATCH) {
    const batch = missing.slice(start, start + SMART_MATCH_BATCH);
    const fits = await writeFitsWith(
      await resolveEngineConfig(),
      loaded.profile,
      batch.map((row) => ({
        title: stripContactInfo(row.title),
        sentence: stripContactInfo(row.rawInput?.trim() || row.description),
        categoryName: row.category.name,
        city: row.city,
      })),
    );
    for (const [no, fit] of fits) {
      const row = batch[no - 1];
      if (!row) continue;
      await storeFit(owner, row.id, fit, loaded.profileHash, fitRequestHash(row));
      written += 1;
    }
  }
  return written;
}
