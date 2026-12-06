/**
 * FİRMASI OLMAYAN PRO HESAP SÖZLEŞMESİ (kurucu, 2026-12-03: "Neden tek firma,
 * normal Pro olup firma olmayanlarda da çıksın bunlar").
 *
 * Firma kurulumu ve akıllı eşleştirme firması olmayan hesapta da çalışır:
 * kurulum profildeki Hakkımda metnini okur, öneri hesap kaydedince geçerli
 * olur; hizmet kategorileri hesaba kaydedilir ve "Size uygun" sekmesi
 * onlarla açılır; akıllı eşleştirme kişiye göre sıralar. Firma çalışma
 * alanındaki davranış değişmez.
 *
 * Run: npx tsx scripts/verify-personal-pro-tools-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${label}`);
  } else {
    fail += 1;
    console.log(`FAIL — ${label}${detail ? `: ${detail}` : ""}`);
  }
}

console.log("\n=== PERSONAL PRO TOOLS V1 ===\n");

const setupRoute = read("src/app/api/company-setup/route.ts");
const serviceStore = read("src/server/profile/service-categories.ts");
const serviceRoute = read("src/app/api/profile/service-categories/route.ts");
const fitStore = read("src/server/ai/smart-match.ts");
const fitRoute = read("src/app/api/smart-match/route.ts");
const list = read("src/app/panel/talepler/page.tsx");
const profilePage = read("src/app/panel/profil/page.tsx");
const profileContent = read("src/components/panel/profile/ProfilePageContent.tsx");
const form = read("src/components/panel/CompanyCategoriesForm.tsx");
const migration = read("prisma/migrations/20261203190000_personal_pro_tools/migration.sql");
const schema = read("prisma/schema.prisma");

check(
  "setup without a firm reads only the person's saved name and Hakkımda text",
  setupRoute.includes("select: { name: true, biography: true }") && setupRoute.includes("Hakkımda metnini yazıp kaydedin") &&
    !/phone: true|email: true|taxNumber: true|address: true/u.test(setupRoute),
);
check(
  "setup in a firm workspace still needs the firm owner",
  setupRoute.includes("if (workspace) {") && setupRoute.includes("canManageCompany(membership.role)") &&
    setupRoute.indexOf("if (workspace) {") < setupRoute.indexOf("canManageCompany(membership.role)"),
);
check(
  "a person's service categories are written only to their own row, only active ones, at most twelve",
  serviceStore.includes('DELETE FROM "UserServiceCategory" WHERE "userId" = ${userId} AND') &&
    serviceStore.includes("isActive: true") && serviceStore.includes("SERVICE_CATEGORY_LIMIT = 12") &&
    serviceRoute.includes("saveServiceCategories(user.id, slugs)") && serviceRoute.includes("await requireUser()"),
);
check(
  "the profile shows service categories and the setup only outside a firm workspace",
  profilePage.includes('entitlements.subject.type === "user"') && profilePage.includes("serviceAreas={serviceAreas}") &&
    profileContent.includes('scope="personal"') && profileContent.includes("{serviceAreas ? ("),
);
check(
  "the personal form saves to the person's categories, keywords go to their alerts",
  form.includes('scope === "personal" ? "/api/profile/service-categories" : "/api/company"') &&
    form.includes('scope === "personal" ? "PUT" : "PATCH"') && form.includes('fetch("/api/monetization/alerts"'),
);
check(
  /* SUPERSEDED (kurucu, 2026-12-06): firma hesabında da firmanın hizmet kategorileriyle açılır;
     kişi kendi kayıtlı kategorileriyle. İkisi de yalnız adres kategori söylemiyorsa. */
  "Size uygun opens with the person's saved categories or the firm's categories, only when the address names none",
  list.includes('tab === "matched" && !editingInterests && !params.interest?.trim()') &&
    list.includes("prisma.companyCategory.findMany({") &&
    list.includes(": await readServiceCategorySlugs(user.id)") &&
    list.includes("savedServiceSlugs.length > 0 ? savedServiceSlugs : parseInterestSlugs(params.interest)"),
);
check(
  "smart matching ranks for the firm in a firm workspace and for the person otherwise",
  list.includes('companyId ? { kind: "company", id: companyId } : { kind: "user", id: user.id }') &&
    fitRoute.includes('let owner: FitOwner = { kind: "user", id: user.id }') && fitRoute.includes('owner = { kind: "company", id: workspace.companyId }'),
);
check(
  "a person's fit profile reads Hakkımda, saved categories, their own alert words and city; not phone or e-mail",
  fitStore.includes("biography: true") && fitStore.includes('FROM "UserServiceCategory"') &&
    fitStore.includes('alertRules: { where: { isActive: true, ownerType: "USER" }') &&
    /select: \{\s*name: true,\s*biography: true,\s*city: true,/u.test(fitStore) && !/phone: true|email: true/u.test(fitStore),
);
check(
  "a person's fits are stored apart from firms and never cover their own requests",
  fitStore.includes('INSERT INTO "UserRequestFit"') && fitStore.includes('FROM "UserRequestFit"') &&
    fitStore.includes("createdById: { not: viewerUserId }"),
);
check(
  "the migration adds only two new tables, follows the person, category and request, and is closed to the data API",
  migration.includes('CREATE TABLE "UserServiceCategory"') && migration.includes('CREATE TABLE "UserRequestFit"') &&
    migration.includes('REFERENCES "User"("id") ON DELETE CASCADE') && migration.includes('REFERENCES "Category"("id") ON DELETE CASCADE') &&
    migration.includes('REFERENCES "Request"("id") ON DELETE CASCADE') &&
    migration.includes('ALTER TABLE "UserServiceCategory" ENABLE ROW LEVEL SECURITY') &&
    migration.includes('ALTER TABLE "UserRequestFit" ENABLE ROW LEVEL SECURITY') &&
    migration.includes('REVOKE ALL ON TABLE "UserServiceCategory" FROM anon, authenticated') &&
    migration.includes('REVOKE ALL ON TABLE "UserRequestFit" FROM anon, authenticated') &&
    !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "(?:User|Category|Request)"\s/mu.test(migration) &&
    schema.includes("model UserServiceCategory {") && schema.includes("model UserRequestFit {"),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
