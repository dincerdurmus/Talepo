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

export type CompanyFitProfile = { profile: FitProfile; profileHash: string; rankable: boolean };

/**
 * Firmanın uyum profili: kendi yazdığı tanıtım, seçtiği kategoriler, firma
 * uyarılarındaki takip kelimeleri ve şehri. Telefon, e-posta, vergi ve adres
 * okunmaz. Profil değişince imza değişir ve uyumlar yeniden hesaplanır.
 */
export async function loadCompanyFitProfile(companyId: string): Promise<CompanyFitProfile | null> {
  const company = await prisma.company.findFirst({
    where: { id: companyId, deletedAt: null },
    select: {
      name: true,
      description: true,
      city: true,
      categories: { select: { category: { select: { name: true } } } },
      alertRules: { where: { isActive: true, ownerType: "COMPANY" }, take: 50, select: { keywords: true } },
    },
  });
  if (!company) return null;
  const keywords = [
    ...new Set(
      company.alertRules
        .flatMap((rule) => (rule.keywords ?? "").split(/[,;|]+/u))
        .map((keyword) => keyword.trim().toLocaleLowerCase("tr"))
        .filter((keyword) => keyword.length >= 3),
    ),
  ].sort();
  const profile: FitProfile = {
    companyName: company.name,
    description: stripContactInfo(company.description?.trim() ?? ""),
    categoryNames: company.categories.map((row) => row.category.name).sort(),
    keywords,
    city: company.city ?? null,
  };
  return { profile, profileHash: fitProfileHash(profile), rankable: canRankWith(profile) };
}

/** Saklanan uyumlardan yalnız firmanın bugünkü profiline ve talebin bugünkü hâline uyanlar döner. */
export async function readFreshFits(
  companyId: string,
  profileHash: string,
  rows: ReadonlyArray<{ id: string; title: string; description: string }>,
): Promise<Map<string, Fit>> {
  const fits = new Map<string, Fit>();
  if (rows.length === 0) return fits;
  const stored = await prisma.$queryRaw<Array<{ requestId: string; score: number; reason: string; profileHash: string; requestHash: string }>>`
    SELECT "requestId", "score", "reason", "profileHash", "requestHash" FROM "CompanyRequestFit"
    WHERE "companyId" = ${companyId} AND "requestId" = ANY(${rows.map((row) => row.id)}::text[])`;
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
 * Eksik uyumları hesaplar ve saklar (firmanın hakkından DÜŞMEZ). Yalnız
 * firmanın görebildiği talepler okunur; firmanın ya da kişinin kendi talebi
 * hesaplanmaz. Döner: yazılan uyum sayısı.
 */
export async function computeMissingFits(companyId: string, viewerUserId: string, requestIds: string[]): Promise<number> {
  const loaded = await loadCompanyFitProfile(companyId);
  if (!loaded || !loaded.rankable) return 0;
  const rows = await prisma.request.findMany({
    where: {
      id: { in: requestIds.slice(0, SMART_MATCH_BATCH * 2) },
      ...supplierVisibleRequestWhere(),
      createdById: { not: viewerUserId },
      OR: [{ companyId: null }, { companyId: { not: companyId } }],
    },
    select: { id: true, title: true, description: true, rawInput: true, city: true, category: { select: { name: true } } },
  });
  const fresh = await readFreshFits(companyId, loaded.profileHash, rows);
  const missing = rows.filter((row) => !fresh.has(row.id));
  let written = 0;
  for (let start = 0; start < missing.length; start += SMART_MATCH_BATCH) {
    const batch = missing.slice(start, start + SMART_MATCH_BATCH);
    const fits = await writeFitsWith(
      resolveEngineConfig(),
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
      await prisma.$executeRaw`
        INSERT INTO "CompanyRequestFit" ("companyId", "requestId", "score", "reason", "profileHash", "requestHash", "writtenAt")
        VALUES (${companyId}, ${row.id}, ${fit.score}, ${fit.reason}, ${loaded.profileHash}, ${fitRequestHash(row)}, now())
        ON CONFLICT ("companyId", "requestId") DO UPDATE
          SET "score" = EXCLUDED."score", "reason" = EXCLUDED."reason", "profileHash" = EXCLUDED."profileHash",
              "requestHash" = EXCLUDED."requestHash", "writtenAt" = EXCLUDED."writtenAt"`;
      written += 1;
    }
  }
  return written;
}
