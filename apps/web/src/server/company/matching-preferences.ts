import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { parseCompanyMatchPreference, type CompanyMatchPreference } from "@/lib/monetization/company-match-preference";

const SCOPE = "company.matching-preference";

// CompanyCategory rows are replaced on every category edit. Use the stable
// company/category pair so unrelated edits never reset previously saved choices.
export function preferenceKey(companyId: string, categoryId: string) {
  return "firm-fit-" + createHash("sha256").update(JSON.stringify([companyId, categoryId])).digest("hex");
}

export type PreferenceReader = Pick<Prisma.TransactionClient, "idempotencyRecord">;

export async function readCompanyPreferences(
  db: PreferenceReader, companyIds: string[], categoryIds: string[],
): Promise<Map<string, CompanyMatchPreference>> {
  const map = new Map<string, CompanyMatchPreference>();
  if (!companyIds.length || !categoryIds.length) return map;
  const ids = companyIds.flatMap(companyId => categoryIds.map(categoryId => preferenceKey(companyId, categoryId)));
  for (let i = 0; i < ids.length; i += 5000) {
    const rows = await db.idempotencyRecord.findMany({
      where: { id: { in: ids.slice(i, i + 5000) }, scope: SCOPE },
      select: { id: true, resourceId: true },
    });
    for (const row of rows) {
      try {
        const preference = parseCompanyMatchPreference(JSON.parse(row.resourceId));
        if (preference) map.set(row.id, preference);
      } catch {
        // Ignore malformed records rather than hiding the whole opportunities feed.
      }
    }
  }
  return map;
}

export async function saveCompanyPreference(
  tx: Prisma.TransactionClient, userId: string, companyId: string, categoryId: string,
  preference: CompanyMatchPreference | null,
) {
  const value = parseCompanyMatchPreference(preference);
  if (preference !== null && !value) return false;
  const link = await tx.companyCategory.findFirst({
    where: {
      companyId, categoryId,
      category: { isActive: true, ...(value?.printing ? { slug: "printing" } : {}) },
      company: {
        deletedAt: null, status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
        members: { some: { userId, role: "OWNER", status: "ACTIVE",
          user: { status: "ACTIVE", deletedAt: null } } },
      },
    },
    select: { id: true },
  });
  if (!link) return false;

  const id = preferenceKey(companyId, categoryId);
  if (!value) {
    await tx.idempotencyRecord.deleteMany({ where: { id, scope: SCOPE } });
  } else {
    const data = { userId, scope: SCOPE, key: id, resourceId: JSON.stringify(value) };
    await tx.idempotencyRecord.upsert({
      where: { id }, create: { id, ...data }, update: { ...data, createdAt: new Date() },
    });
  }
  return true;
}
