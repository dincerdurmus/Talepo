/**
 * YAYIN ÖNCESİ KATEGORİ SORUSU — kullanıcı uyarılmadan incelemeye düşmez
 * (2026-11-28).
 *
 * NEYİ MÜHÜRLER. Sunucu onaysız ve emin olunmayan kökü anında yayınlamıyor
 * (`verify-category-unsure-hold-v1`). Bu kapı öbür yarıyı ölçer: /talep'in
 * yayın penceresi o talebi GÖNDERMEDEN ÖNCE soruyor mu, ve sorduğunda verdiği
 * söz doğru mu?
 *
 *   PARİTE      Soru sorulur  ⇔  sunucu talebi SIRF kategori yüzünden tutardı.
 *               İki yönlü: sorulmadan tutulan talep "habersiz inceleme",
 *               tutulmayacakken sorulan talep "boşuna soru"dur.
 *   SÖZ         Soru soruldu ve kullanıcı onayladıysa sunucu talebi TUTMAZ.
 *               Pencere "onaylarsanız hemen yayınlanır" diyor; bu cümle
 *               sunucunun gerçek davranışıyla ölçülür.
 *
 * İkisi de taze cümle setinin 473 satırında, GERÇEK sunucu ayrıştırıcısına
 * karşı koşar. Karşılaştırılan iki taraf ayrı yollardan gelir: soru saf
 * modelden, hüküm `parseCreateRequestInput`ten.
 *
 * MUTASYON. `--mutate` soruyu susturur (model her zaman `null`); kapı o
 * durumda KIRMIZI vermek zorundadır. Normal koşu aynı denetimi kendi içinde
 * yapar.
 *
 * SAF: ağ yok, veritabanı yok. Sayfa kaynağı yalnız iki bağlantı denetimi
 * için OKUNUR; davranış iddiası modelden ve ayrıştırıcıdan gelir.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { syncFromText } from "../src/lib/request-composer/sync";
import {
  buildPublishCategoryCheck,
  buildPublishMissingCategoryNotice,
  categoryUserChoiceAtPublish,
  resolvePublishCategorySlug,
  type PublishCategoryCheckInput,
  type PublishCategoryCheckModel,
} from "../src/lib/request-composer/v2/publish-category-check";
import { getCategoryById } from "../src/lib/request-category-engine";
import { talepoRootIds } from "../src/lib/request-decisions/category-membership-proof";
import { parseCreateRequestInput } from "../src/server/request/request-schema";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

const MUTATE = process.argv.includes("--mutate");
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOTS = new Set(talepoRootIds());

type Check = { name: string; ok: boolean; detail: string };

/** Sayfanın `proposedCategoryId` sırasının kullanıcı dokunuşu olmayan kolu. */
function untouchedCategory(text: string): string | null {
  const state = syncFromText(null, text).state;
  const u = state.understanding;
  let id: string | null = null;
  if (u.category.status === "CONFIDENT" && u.category.value) id = u.category.value;
  else if (state.categoryId) id = state.categoryId;
  else if (u.category.status === "TENTATIVE" && u.category.value) id = u.category.value;
  return id && ROOTS.has(id) ? id : null;
}

function payload(text: string, slug: string, userChoice: string | null) {
  const label = getCategoryById(slug)?.label ?? "Belirsiz kategori (sistem)";
  return {
    title: text.slice(0, 60).padEnd(3, "."),
    description: text.padEnd(10, "."),
    rawInput: text,
    category: { slug, name: label },
    city: "İstanbul",
    district: "Kadıköy",
    budgetMax: 10000,
    /* 2026-11-30 KALICI KARAR (kurucu): sunucu yayını bütçe metni, il/ilçe ve
       ürün köklerinde miktar olmadan kabul etmez (f809809). Bu doğrulayıcı
       kategori sorusunu ölçer; üç kapı dolu verilir ki satırlar kategori
       dışı bir sebeple reddedilip ölçümden düşmesin (önce karşılaştırılan=0). */
    budget: "10000",
    quantity: "1 adet",
    fields: [],
    discoveryProjection: {
      kind: "discovery_projection",
      version: 1,
      taxonomyNodeIds: [],
      understanding: {
        categoryResolution: { userSelected: false, userChoice },
      },
    },
  };
}

type ServerView = "PUBLISH" | "HELD_CATEGORY" | "HELD_OTHER" | "REJECTED";

function serverView(text: string, slug: string, userChoice: string | null): ServerView {
  try {
    const parsed = parseCreateRequestInput(payload(text, slug, userChoice));
    /* 2026-11-28: onaysız kök artık bekletilmez, kategorisiz yayınlanır.
       "HELD_CATEGORY" etiketi sözü korur: soru sorulmazsa talep kullanıcının
       gördüğü kökle çıkmaz. Kategori dışı bir bekletme ayrı sınıftır. */
    if (parsed.publishHold?.evidence) return "HELD_OTHER";
    return parsed.categoryDowngradedFrom ? "HELD_CATEGORY" : "PUBLISH";
  } catch {
    return "REJECTED";
  }
}

function run(silenced: boolean): Check[] {
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail = "") =>
    checks.push({ name, ok, detail });
  const ask = (input: PublishCategoryCheckInput): PublishCategoryCheckModel | null =>
    silenced ? null : buildPublishCategoryCheck(input);

  const base = { categoryUserChoice: null, categoryLockedByUser: false } as const;
  const sure = "kadıköyde 2+1 kiralık daire 30 bine kadar";
  const unsure = "beton mikseri arıyorum acil";

  // A — model
  const a1 = ask({ ...base, rawText: unsure, selectedCategoryId: "appliances" });
  check("A1 emin değil + onaysız → sorulur", a1 !== null);
  check(
    "A2 soru kategorinin KULLANICI adını taşır, ham kimliği değil",
    a1 !== null && a1.prompt.includes("Beyaz Eşya") && !a1.prompt.includes("appliances"),
    a1?.prompt ?? "model yok",
  );
  check(
    "A3 iki yol da gönderir: onay ve 'emin değilim' etiketleri dolu",
    a1 !== null && a1.confirmLabel.length > 0 && a1.unsureLabel.length > 0 && a1.changeLabel.length > 0,
  );
  check("A4 emin + aynı kök → sorulmaz", buildPublishCategoryCheck({ ...base, rawText: sure, selectedCategoryId: "real-estate" }) === null);
  check("A5 kartta onaylanmış → sorulmaz", buildPublishCategoryCheck({ rawText: unsure, selectedCategoryId: "appliances", categoryLockedByUser: false, categoryUserChoice: "picked_candidate" }) === null);
  check("A6 elle kilitli → sorulmaz", buildPublishCategoryCheck({ rawText: unsure, selectedCategoryId: "machinery", categoryLockedByUser: true, categoryUserChoice: null }) === null);
  check("A7 'Talepo karar versin' → kök iddia edilmez, sorulmaz", buildPublishCategoryCheck({ rawText: unsure, selectedCategoryId: "appliances", categoryLockedByUser: false, categoryUserChoice: "defer_to_talepo" }) === null);
  check("A8 kategori seçili değil → sorulmaz", buildPublishCategoryCheck({ ...base, rawText: unsure, selectedCategoryId: "" }) === null);
  check("A9 bilinmeyen kök → sorulmaz", buildPublishCategoryCheck({ ...base, rawText: unsure, selectedCategoryId: "boyle-bir-kok-yok" }) === null);
  check(
    "A10 kapsam dışı talepte kategori sorulmaz (söz tutulamaz)",
    buildPublishCategoryCheck({ ...base, rawText: "ağrı kesici arıyorum", selectedCategoryId: "health" }) === null,
  );

  // B — yayın yüküne yazılan seçim
  check("B1 pencerede onay → picked_candidate", categoryUserChoiceAtPublish({ categoryUserChoice: null, confirmedAtPublish: true }) === "picked_candidate");
  check("B2 onay yok → seçim yok", categoryUserChoiceAtPublish({ categoryUserChoice: null, confirmedAtPublish: false }) === null);
  check("B3 önceki karar ezilmez", categoryUserChoiceAtPublish({ categoryUserChoice: "defer_to_talepo", confirmedAtPublish: true }) === "defer_to_talepo");
  check("B4 kilitsiz 'başka alan' kök iddia etmez", resolvePublishCategorySlug({ categoryUserChoice: "other_domain", categoryLockedByUser: false, selectedCategoryId: "health" }) === "unresolved");
  check("B5 kilitli 'başka alan' seçilen kökle gider", resolvePublishCategorySlug({ categoryUserChoice: "other_domain", categoryLockedByUser: true, selectedCategoryId: "health" }) === "health");

  // C — parite ve söz, 473 taze cümlede gerçek ayrıştırıcıya karşı
  const silentHold: string[] = [];
  const needlessAsk: string[] = [];
  const brokenPromise: string[] = [];
  let asked = 0;
  let compared = 0;
  for (const [id, text] of FRESH_HOLDOUT_2026_11_27) {
    const slug = untouchedCategory(text);
    if (!slug) continue; // kök iddia edilmiyor: soru da bekletme de yok
    const server = serverView(text, slug, null);
    if (server === "REJECTED") continue; // kapsam dışı: yayın kapısı zaten kapalı
    compared += 1;
    const model = ask({ ...base, rawText: text, selectedCategoryId: slug });
    if (model) asked += 1;
    if (server === "HELD_CATEGORY" && !model) silentHold.push(`${id} "${text}"`);
    if (server !== "HELD_CATEGORY" && model) needlessAsk.push(`${id} "${text}" (${server})`);
    if (model && serverView(text, slug, "picked_candidate") !== "PUBLISH") {
      brokenPromise.push(`${id} "${text}"`);
    }
  }
  check("C1 parite ölçüldü (karşılaştırılan satır > 300)", compared > 300, `karşılaştırılan=${compared}`);
  check("C2 habersiz inceleme yok: tutulacak her talep önce sorulur", silentHold.length === 0, silentHold.slice(0, 5).join(" · "));
  check("C3 boşuna soru yok: sorulan her talep gerçekten tutulurdu", needlessAsk.length === 0, needlessAsk.slice(0, 5).join(" · "));
  check("C4 söz tutulur: onaylanan talep anında yayınlanır", brokenPromise.length === 0, brokenPromise.slice(0, 5).join(" · "));
  check("C5 soru gerçekten soruluyor (sorulan satır > 0)", asked > 0, `sorulan=${asked}`);
  if (!silenced) console.log(`PARİTE: karşılaştırılan=${compared} · sorulan=${asked}`);

  // D — sayfa bağlantısı (yalnız iki bağlantı; davranış yukarıda ölçüldü)
  const page = fs.readFileSync(path.join(here, "..", "src", "app", "talep", "page.tsx"), "utf8");
  check(
    "D1 yayın yükü ve taslak pencere onayını taşıyan seçimi yazar",
    page.includes("userChoice: publishCategoryUserChoice") &&
      page.includes("categoryUserChoice: publishCategoryUserChoice"),
  );
  check(
    "D2 onay işleyicisi düğmeye doğrudan bağlı değil (olay nesnesi onay sayılmaz)",
    !/onClick=\{confirmPublish\}/.test(page) && page.includes("confirmPublish(true)"),
  );

  // E — alan bulunamadı hatırlatması (2026-11-28): soru değil, yayını tutmaz
  const missingBase = { categoryUserChoice: null, categoryLockedByUser: false, selectedCategoryId: null } as const;
  const e1 = buildPublishMissingCategoryNotice({ ...missingBase, rawText: "deri ceket arıyorum siyah erkek" });
  check("E1 alan iddia edilmiyorsa yayından önce hatırlatılır", e1 !== null && e1.chooseLabel.length > 0 && e1.publishLabel.length > 0);
  const e2 = buildPublishMissingCategoryNotice({ ...missingBase, categoryUserChoice: "none_of_these", rawText: "deri ceket arıyorum siyah erkek" });
  check("E2 kullanıcı 'hiçbiri' dediyse hatırlatılmaz", e2 === null);
  const e3 = buildPublishMissingCategoryNotice({ ...missingBase, rawText: "sahte kimlik yaptırmak istiyorum" });
  check("E3 yayınlanamayacak talepte hatırlatma gösterilmez", e3 === null);
  const e4 = buildPublishMissingCategoryNotice({ ...missingBase, categoryLockedByUser: true, selectedCategoryId: "furniture", rawText: "deri ceket arıyorum siyah erkek" });
  check("E4 alan seçilmişse hatırlatılmaz", e4 === null);

  return checks;
}

console.log("=== verify-publish-category-check-v1 ===");
const checks = run(MUTATE);
for (const c of checks) {
  console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  [${c.detail}]`}`);
}
const failed = checks.filter((c) => !c.ok).length;

if (MUTATE) {
  console.log(`MUTASYON (soru susturuldu): ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

const mutated = run(true).filter((c) => !c.ok).length;
console.log(`MUTASYON KONTROLÜ: soru susturulunca ${mutated} kontrol düşüyor`);
const blind = mutated === 0;
console.log(`${checks.length - failed} passed, ${failed + (blind ? 1 : 0)} failed`);
if (failed > 0 || blind) {
  console.error("KIRMIZI — kullanıcı uyarılmadan incelemeye düşebiliyor, boşuna soruluyor ya da kapı kör.");
  process.exit(1);
}
console.log("YEŞİL — tutulacak her talep yayın öncesi soruluyor ve verilen söz tutuluyor.");
