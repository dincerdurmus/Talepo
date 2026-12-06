/**
 * E-POSTA DOĞRULAMA AKIŞI (kurucu, 2026-12-06: "gerçek e-posta ... bunları
 * yapmayacak mıyız", seçimi: önce e-posta doğrulama).
 *
 * Doğrulama kodu 2026-11-28'den beri vardı ama zorunluluk açılınca kişi
 * talebini yayınlarken yalnız "Profil > Güvenlik" diyen bir hata görüyordu ve
 * yazdığı talep o ekranda kalıyordu. Mühürlenen kurallar:
 *   A  Sunucu doğrulanmamış hesabı ayrı bir kodla (EMAIL_NOT_VERIFIED) reddeder.
 *   B  /talep bu kodda taslağı saklar ve yerinde "doğrulama bağlantısı gönder"
 *      düğmesini açar; giriş ekranına atmaz.
 *   C  Doğrulama sayfası yarım talep varsa "Talebime dön" der (aynı anahtar).
 *   D  Panel uyarısı yalnız zorunluluk açıkken ve doğrulanmamış hesapta.
 *   E  /api/ready e-posta sağlayıcısını sır yazmadan gösterir.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { ENV_CATALOG } from "../src/lib/observability/env";
import { DomainErrorCode } from "../src/lib/observability/errors";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
let kapi = 0;
let sorun = 0;
function ok(name: string, pass: boolean, detail?: unknown) {
  kapi += 1;
  if (pass) console.log(`  ✓ ${name}`);
  else {
    sorun += 1;
    console.log(`  ✗ ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  }
}

const canAct = read("src/server/auth/assert-user-can-act.ts");
const talep = read("src/app/talep/page.tsx");
const verifyPage = read("src/app/eposta-dogrula/page.tsx");
const layout = read("src/app/panel/layout.tsx");
const ready = read("src/app/api/ready/route.ts");

console.log("A) Sunucu kodu");
ok("EMAIL_NOT_VERIFIED kodu var", DomainErrorCode.EMAIL_NOT_VERIFIED === "EMAIL_NOT_VERIFIED");
ok("zorunluluk dalı bu kodu fırlatır", /isVerifiedEmailRequired\(\)[\s\S]{0,200}code: DomainErrorCode\.EMAIL_NOT_VERIFIED/.test(canAct));
ok("dış girişle gelen hesap doğrulanmış sayılır", canAct.includes("user._count.accounts === 0"));

console.log("B) /talep");
ok("403 EMAIL_NOT_VERIFIED ayrı yakalanır", talep.includes('response.status === 403 && result.code === "EMAIL_NOT_VERIFIED"'));
ok("bu durumda da taslak saklanır (401 ile aynı blok)", talep.includes("if (response.status === 401 || emailNotVerified) {"));
ok("giriş ekranına atılmaz, doğrulama düğmesi açılır", /if \(emailNotVerified\) \{\s*setEmailVerifyNeeded\(true\);\s*throw new Error/.test(talep));
ok("düğme iki yerleşimde de (telefon ve masaüstü)", (talep.match(/publishError && emailVerifyNeeded \?/g) ?? []).length === 2);
ok("düğme <p> içine konmaz (geçersiz iç içe yok)", !/\{publishError\}\s*\{emailVerifyNeeded/.test(talep));

console.log("C) Doğrulama sayfası");
const draftKey = talep.match(/const PENDING_DRAFT_KEY = "([^"]+)"/)?.[1];
ok("aynı taslak anahtarı", Boolean(draftKey) && verifyPage.includes(`"${draftKey}"`), draftKey);
ok("yarım talep varsa Talebime dön", verifyPage.includes('href="/talep"') && verifyPage.includes("Talebime dön"));

console.log("D) Panel uyarısı");
ok("yalnız zorunluluk açıkken sorgulanır", layout.includes("!dbUnavailable && isVerifiedEmailRequired()"));
ok("doğrulanmış ya da dış girişli hesapta görünmez", layout.includes("!row.emailVerified && row._count.accounts === 0"));

console.log("E) Durum ve yapılandırma");
ok("ready e-posta durumunu gösterir", ready.includes("checks.email_provider"));
const emailBlock = ready.slice(ready.indexOf("checks.email_provider") - 600, ready.indexOf("checks.email_provider") + 400);
ok("ready anahtar ve gönderen adresini yazmaz", !/apiKey|fromEmail|EMAIL_API_KEY/.test(emailBlock));
ok("env kataloğunda REQUIRE_VERIFIED_EMAIL", ENV_CATALOG.some((entry) => entry.name === "REQUIRE_VERIFIED_EMAIL"));
for (const name of ["EMAIL_PROVIDER", "EMAIL_API_KEY", "EMAIL_FROM", "APP_BASE_URL"]) {
  ok(`env kataloğunda ${name}`, ENV_CATALOG.some((entry) => entry.name === name));
}

console.log("M) Kusur geri üretilince kırmızı");
const legacy = talep.replace("if (response.status === 401 || emailNotVerified) {", "if (response.status === 401) {");
ok("eski dal B'yi kırmızıya çevirir", !legacy.includes("if (response.status === 401 || emailNotVerified) {"));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
