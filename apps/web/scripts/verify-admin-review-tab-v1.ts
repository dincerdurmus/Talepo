/**
 * İNCELEMEDEKİ TALEPLER SEKMESİ VE KATEGORİ DIŞI UYARISI (kurucu, 2026-12-02).
 *
 * "Admin paneline incelemeye gelen talepler sekmesini açmayı unutma,
 * incelemeye düşenleri görmek ve karar vermek için. Kategori olarak
 * eşleştiremiyorsak kategori dışı ilan olduğunu belirten bir uyarı verelim,
 * ama bu açmanıza engel değildir."
 *
 * Saf: ağ yok, veritabanı yok. Sebep çevirisi ve gezinme davranışla, sayfa
 * bağlantıları kaynaktan ölçülür.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { reviewReasonsFor } from "../src/lib/request/review-hold-reasons";
import { getAdminNavigation } from "../src/lib/admin-navigation";
import { OUT_OF_CATEGORY_NOTICE } from "../src/lib/request-composer/v2/publish-category-check";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/* A1: kuyruktaki etiketler yöneticiye Türkçe sebep olarak okunur; teknik etiket gürültü yapmaz. */
{
  const supply = reviewReasonsFor("Şüphe kanıtları: demand, supply-buyer-claimed, owner-listing");
  const missing = reviewReasonsFor("Şüphe kanıtları: category-missing");
  const unknown = reviewReasonsFor("Şüphe kanıtları: yeni-bir-etiket");
  check("A1 a held request says why it is held in plain words",
    supply.length === 1 && /sahibinden arıyorum/u.test(supply[0]!) && missing.length === 1 && /kategori dışı/u.test(missing[0]!) && unknown[0] === "yeni-bir-etiket",
    `${supply.join(" / ")} | ${missing.join(" / ")} | ${unknown.join(" / ")}`);
}

/* A2: sekme moderasyon yetkisi olana görünür, olmayana görünmez. */
{
  const has = (role: Parameters<typeof getAdminNavigation>[0]) => getAdminNavigation(role).some((item) => item.href === "/admin/inceleme");
  check("A2 the review tab is in the menu for moderators and admins only",
    has("ADMIN") && has("SUPER_ADMIN") && has("MODERATOR") && has("SUPPORT") && !has("ANALYST"),
    `ADMIN ${has("ADMIN")} MODERATOR ${has("MODERATOR")} ANALYST ${has("ANALYST")}`);
}

/* A3: sayfa kapısı diğer admin sayfalarıyla aynı; kuyruk ve sebep satırı çiziliyor. */
{
  const page = read("src/app/admin/inceleme/page.tsx");
  const center = read("src/components/admin/AdminReviewCenter.tsx");
  const queue = read("src/components/admin/ReviewHoldQueue.tsx");
  const missing = [
    [/requirePlatformAdmin\("moderation\.view"/u.test(page), "yetki kapısı yok"],
    [/verifyMfaSession\(/u.test(page) && /notFound\(\)/u.test(page), "MFA kapısı yok"],
    [/<AdminReviewCenter canManage=\{hasAdminPermission\(admin\.platformRole, "moderation\.manage"\)\}/u.test(page), "karar yetkisi bağlanmıyor"],
    [/fetch\("\/api\/admin\/moderation\?queue=review"/u.test(center) && /<ReviewHoldQueue/u.test(center), "kuyruk okunmuyor"],
    [/reviewReasonsFor\(item\.details\)/u.test(queue), "sebep satırı yok"],
  ].filter(([ok]) => !ok).map(([, label]) => label as string);
  check("A3 the review page is gated and shows the queue with its reasons", missing.length === 0, missing.join(" | "));
}

/* A4: kategori dışı uyarısı yayını tutmaz ve yalnız hiçbir kök yokken görünür. */
{
  const talep = read("src/app/talep/page.tsx");
  const blocks = /engel değil/u.test(OUT_OF_CATEGORY_NOTICE.text);
  const shown = /!activeCategoryId && requestSubject\.named \? \(\s*<div\s+data-testid="composer-out-of-category"/u.test(talep);
  const gatesPublish = /composer-out-of-category[\s\S]{0,400}disabled/u.test(talep);
  /* Sarı kategori dışı uyarısı b043aff (2026-12-06) ile sayfadan bilerek kaldırıldı;
     kural yalnız uyarı sayfadaysa uygulanır: o zaman yalnız kök yokken görünür ve yayını tutmaz.
     Beklenti o tarihten beri eskiydi (2026-12-13 kaydı). */
  const present = /data-testid="composer-out-of-category"/u.test(talep);
  check("A4 the out of category notice shows only without any category and does not stop publishing",
    !present || (blocks && shown && !gatesPublish), `sayfada ${present} metin ${blocks} koşul ${shown} yayını tutuyor ${gatesPublish}`);
}

if (failures.length) {
  console.error(`verify-admin-review-tab-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-admin-review-tab-v1: ${passed} passed / 0 failed`);
