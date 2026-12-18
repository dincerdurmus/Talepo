// Local contract test. No database connection, account or network required.
import assert from "node:assert/strict";
import { parseCompanyMatchPreference } from "../src/lib/monetization/company-match-preference";
import type { PrintCapability } from "../src/lib/printing/types";
import {
  preferenceKey, readCompanyPreferences, saveCompanyPreference,
} from "../src/server/company/matching-preferences";

const old = { paused: false, minUnits: null, cities: ["İstanbul"], specialties: ["Ofset"] };
const row: PrintCapability = {
  productId: "cepli-dosya", unit: "adet", min: 100, max: 2500, minLot: 50, days: 5,
  cities: ["İstanbul"], partner: false, operations: ["Özel kesim", "Cep yapıştırma"],
};
const next = { ...old, printing: [row] };
assert.deepEqual(parseCompanyMatchPreference(old), old);
assert.deepEqual(parseCompanyMatchPreference(next), next);
assert.deepEqual(parseCompanyMatchPreference({ ...old, printing: [] }), old);
for (const bad of [null, true, [row, row], [{ ...row, min: 3000 }], [{ ...row, operations: ["Bilinmeyen"] }]]) {
  assert.equal(parseCompanyMatchPreference({ ...old, printing: bad }), null);
}
assert.equal(parseCompanyMatchPreference({ ...next, companyId: "foreign" }), null);
assert.equal(parseCompanyMatchPreference({ ...old, extra: "unknown" }), null);

type Stored = { id: string; resourceId: string };
const cache = new Map<string, Stored>();
const db = {
  companyCategory: {
    async findFirst({ where }: {
      where: { categoryId: string; category: { isActive: boolean; slug?: string };
        company: { members: { some: { role: string; status: string; userId: string } } } };
    }) {
      assert.equal(where.category.isActive, true);
      const member = where.company.members.some;
      assert.equal(member.role, "OWNER");
      assert.equal(member.status, "ACTIVE");
      if (member.userId !== "owner") return null;
      if (where.category.slug && where.category.slug !== (where.categoryId === "p" ? "printing" : "automotive")) return null;
      return { id: "link" };
    },
  },
  idempotencyRecord: {
    async upsert({ create }: { create: Stored }) { cache.set(create.id, create); },
    async findMany({ where }: { where: { id: { in: string[] } } }) {
      return [...cache.values()].filter(row => where.id.in.includes(row.id));
    },
    async deleteMany({ where }: { where: { id: string } }) { cache.delete(where.id); },
  },
} as unknown as Parameters<typeof saveCompanyPreference>[0];

async function verify() {
  assert.equal(await saveCompanyPreference(db, "owner", "firm", "auto", next), false);
  assert.equal(await saveCompanyPreference(db, "other", "firm", "p", next), false);
  assert.equal(cache.size, 0);
  assert.equal(await saveCompanyPreference(db, "owner", "firm", "auto", old), true);
  assert.equal(await saveCompanyPreference(db, "owner", "firm", "p", next), true);
  const stored = await readCompanyPreferences(db, ["firm"], ["p", "auto"]);
  assert.deepEqual(stored.get(preferenceKey("firm", "p")), next);
  assert.deepEqual(stored.get(preferenceKey("firm", "auto")), old);
  assert.equal(await saveCompanyPreference(db, "owner", "firm", "p", null), true);
  assert.equal(cache.has(preferenceKey("firm", "p")), false);
  assert.equal(cache.has(preferenceKey("firm", "auto")), true);
  console.log("PASS — printing preferences, backward compatibility, category and owner restrictions, reset");
}
void verify();
