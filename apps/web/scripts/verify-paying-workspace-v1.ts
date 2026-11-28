/**
 * ÜCRETİ ÖDENEN ÇALIŞMA ALANI — saf karar ile veritabanı yüklemi aynı şeyi
 * söyler (2026-11-28).
 *
 * NEYİ MÜHÜRLER. Dağıtım, hangi firmanın talep alacağına `payingWorkspaceWhere`
 * yüklemiyle sorguda karar verir. Hak tablosu ise aynı kararı
 * `resolveWorkspaceEffectivePlan` ile satır satır verir. İkisi ayrışırsa bir
 * firma ya hakkı olduğu hâlde talep almaz ya da üyeliği bittiği hâlde almaya
 * devam eder (ölçülen kusur: popülasyon simülasyonu, üyeliği biten firmalar).
 *
 * NASIL. Yüklem burada küçük bir değerlendiriciyle, saf kararın gördüğü aynı
 * dört alan üstünde çalıştırılır ve 156 birleşimin hepsinde saf kararla
 * karşılaştırılır. Yüklemin yapısı değişirse (başka bir alan okursa)
 * değerlendirici onu tanımaz ve kapı kırmızıya döner.
 *
 * MUTASYON. `--mutate` yüklemin bitiş tarihi koşulunu yok sayar.
 *
 * SAF: ağ yok, veritabanı yok.
 */
import {
  isPayingWorkspace,
  payingWorkspaceWhere,
} from "../src/lib/membership/paying-workspace";
import type { PlanTierId } from "../src/lib/membership/plans";

const MUTATE = process.argv.includes("--mutate");
const NOW = new Date("2026-11-28T09:00:00.000Z");
const TIERS: PlanTierId[] = ["STANDARD", "PREMIUM", "PROFESSIONAL", "CORPORATE"];
const EXPIRIES: Array<{ label: string; value: Date | null }> = [
  { label: "süresiz", value: null },
  { label: "ileride", value: new Date(NOW.getTime() + 86_400_000) },
  { label: "geçmiş", value: new Date(NOW.getTime() - 86_400_000) },
];

type Row = { planTier: PlanTierId; planExpiresAt: Date | null };
type Company = Row & { owner: Row | null };

class UnknownPredicate extends Error {}

function evalExpiry(clauses: unknown, row: Row, ignoreExpiry: boolean): boolean {
  if (!Array.isArray(clauses) || clauses.length !== 2) throw new UnknownPredicate("bitiş koşulu iki dallı değil");
  if (ignoreExpiry) return true;
  return clauses.some((clause) => {
    const value = (clause as { planExpiresAt?: unknown }).planExpiresAt;
    if (value === null) return row.planExpiresAt === null;
    const gt = (value as { gt?: Date } | undefined)?.gt;
    if (!(gt instanceof Date)) throw new UnknownPredicate("bitiş koşulu tanınmadı");
    return row.planExpiresAt !== null && row.planExpiresAt.getTime() > gt.getTime();
  });
}

function evalRow(predicate: unknown, row: Row, ignoreExpiry: boolean): boolean {
  const p = predicate as { planTier?: { in?: unknown }; OR?: unknown };
  const keys = Object.keys(p).sort().join(",");
  if (keys !== "OR,planTier") throw new UnknownPredicate(`beklenmeyen alanlar: ${keys}`);
  const tiers = p.planTier?.in;
  if (!Array.isArray(tiers)) throw new UnknownPredicate("plan listesi yok");
  return tiers.includes(row.planTier) && evalExpiry(p.OR, row, ignoreExpiry);
}

function evalWhere(company: Company, ignoreExpiry: boolean): boolean {
  const where = payingWorkspaceWhere(NOW) as { OR?: unknown[] };
  if (!Array.isArray(where.OR) || where.OR.length !== 2 || Object.keys(where).length !== 1) {
    throw new UnknownPredicate("yüklem iki dallı tek OR değil");
  }
  const [own, viaOwner] = where.OR as [unknown, { members?: { some?: Record<string, unknown> } }];
  const some = viaOwner.members?.some;
  if (!some || some.role !== "OWNER" || some.status !== "ACTIVE" || Object.keys(some).sort().join(",") !== "role,status,user") {
    throw new UnknownPredicate("sahip dalı ACTIVE OWNER üstünden okumuyor");
  }
  return (
    evalRow(own, company, ignoreExpiry) ||
    (company.owner !== null && evalRow(some.user, company.owner, ignoreExpiry))
  );
}

function run(ignoreExpiry: boolean): { checked: number; mismatches: string[]; structural: string | null } {
  const mismatches: string[] = [];
  let checked = 0;
  const owners: Array<Row | null> = [null];
  for (const tier of TIERS) for (const expiry of EXPIRIES) owners.push({ planTier: tier, planExpiresAt: expiry.value });
  try {
    for (const tier of TIERS) {
      for (const expiry of EXPIRIES) {
        for (const owner of owners) {
          const company: Company = { planTier: tier, planExpiresAt: expiry.value, owner };
          const pure = isPayingWorkspace({
            companyStoredPlanTier: company.planTier,
            companyExpiresAt: company.planExpiresAt,
            ownerStoredPlanTier: owner?.planTier ?? null,
            ownerExpiresAt: owner?.planExpiresAt ?? null,
            now: NOW,
          });
          const db = evalWhere(company, ignoreExpiry);
          checked += 1;
          if (pure !== db) {
            mismatches.push(
              `firma=${tier}/${expiry.label} sahip=${owner ? `${owner.planTier}/${owner.planExpiresAt === null ? "süresiz" : owner.planExpiresAt > NOW ? "ileride" : "geçmiş"}` : "yok"} saf=${pure} yüklem=${db}`,
            );
          }
        }
      }
    }
  } catch (error) {
    if (error instanceof UnknownPredicate) return { checked, mismatches, structural: error.message };
    throw error;
  }
  return { checked, mismatches, structural: null };
}

console.log("=== verify-paying-workspace-v1 ===");
const result = run(MUTATE);
const ok = result.structural === null && result.mismatches.length === 0 && result.checked === 156;
console.log(`${ok ? "PASS" : "FAIL"}  saf karar ile yüklem ${result.checked} birleşimde aynı${ok ? "" : `  [${result.structural ?? result.mismatches.slice(0, 5).join(" · ")}]`}`);
const lapsedOwner = isPayingWorkspace({ companyStoredPlanTier: "STANDARD", companyExpiresAt: null, ownerStoredPlanTier: "PROFESSIONAL", ownerExpiresAt: new Date(NOW.getTime() - 1000), now: NOW });
const activeOwner = isPayingWorkspace({ companyStoredPlanTier: "STANDARD", companyExpiresAt: null, ownerStoredPlanTier: "PROFESSIONAL", ownerExpiresAt: null, now: NOW });
const anchors = lapsedOwner === false && activeOwner === true;
console.log(`${anchors ? "PASS" : "FAIL"}  sahibin üyeliği bitince çalışma alanı ücretli sayılmaz, sürerken sayılır`);
if (MUTATE) {
  const failed = (ok ? 0 : 1) + (anchors ? 0 : 1);
  console.log(`MUTASYON (bitiş tarihi yok sayıldı): ${2 - failed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
const mutated = run(true).mismatches.length;
console.log(`MUTASYON KONTROLÜ: bitiş tarihi yok sayılınca ${mutated} birleşim ayrışıyor`);
const blind = mutated === 0;
const failed = (ok ? 0 : 1) + (anchors ? 0 : 1) + (blind ? 1 : 0);
console.log(`${3 - failed} passed, ${failed} failed`);
if (failed > 0) {
  console.error("KIRMIZI — dağıtım yüklemi hak tablosundan ayrışıyor ya da kapı kör.");
  process.exit(1);
}
console.log("YEŞİL — dağıtım yüklemi ile hak tablosu aynı firmaları ücretli sayıyor.");
