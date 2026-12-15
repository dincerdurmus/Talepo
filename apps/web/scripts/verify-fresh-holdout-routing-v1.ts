/**
 * TAZE CÜMLE KAPISI — "sessiz yanlış" sayısını cırcıra bağlar (2026-11-27).
 *
 * NEDEN VAR. Depodaki korpuslar (1077 adversarial, 5944 routing, açık küme)
 * kural yazılırken OKUNDU; yeşil olmaları motorun görmediği üslupta ne
 * yaptığını söylemez. Bu kapı, hiçbir fixture'a bakılmadan yazılmış 473
 * gündelik cümleyi GERÇEK yayın yolundan geçirir ve her satırın nereye
 * düşeceğini dondurur.
 *
 * NEYİ ÖLÇER — yayın anındaki kategori, anlama kararı değil. `/talep` sayfası
 * kategoriyi şu sırayla seçer (bkz. `app/talep/page.tsx` → `proposedCategoryId`):
 *   EMİN anlama kararı > composer `categoryId` (ipucu yolu) > TENTATIVE karar.
 * Kategori onayı yayın için zorunlu olmadığından (kurucu kararı, 2026-09-12)
 * kullanıcı karta dokunmazsa talep BU kökle yayınlanır ve dağıtım yalnız o
 * kökü seçmiş firmalara gider. Yani TENTATIVE-ama-yanlış bir karar, dağıtım
 * açısından EMİN-ama-yanlış kadar sessizdir. Bu kapı ikisini de sayar.
 *
 * SINIFLAR.
 *   OK_SURE / OK_UNSURE        doğru kök (emin / emin değil)
 *   UNRESOLVED                 kökü olan talep kategorisiz kaldı (güvenli ama eksik)
 *   WRONG_SURE / WRONG_UNSURE  yanlış kök — "sessiz yanlış", ana metrik
 *   NONE_OK                    kök dışı talep kategorisiz kaldı (doğru)
 *   NONE_CLAIMED_*             kök dışı talep bir köke bağlandı
 *   BLOCK_OK / BLOCK_LEAK      yayınlanmaması gereken talep durdu / geçti
 *   HELD                       kökü olan talep yayın kapısında tutuldu
 *
 * CIRCIR. Taban (`fixtures/fresh-holdout-baseline-2026-11-27.json`) her satırın
 * ölçülen sınıfını taşır. BU SAYILAR ONAYLANMIŞ HEDEF DEĞİLDİR; 2026-11-27'de
 * `integration/talepo-dev` üzerinde ölçülen mevcut durumdur ve yalnız
 * değişimi yakalar. Sınıfı KÖTÜLEŞEN tek satır kapıyı kırmızı yapar. Sınıfı
 * İYİLEŞEN satır da kırmızı yapar — kazanılan zemin tabana yazılmazsa sessizce
 * geri verilebilir (`run-verify-battery.mjs` ile aynı gerekçe). Tabanı
 * yenilemek: `--write-baseline` (yalnız iyileşme ölçüldükten sonra, bilerek).
 *
 * ONAYSIZ YAYIN KURALI (kurucu kararı, 2026-11-27: "emin değilse emin gibi
 * davranmasın"). Sınıflar motorun KALİTESİNİ anlatır ve bu kuralla değişmez.
 * Kuralın kendisi ayrıca ölçülür: her satır, kullanıcı kategoriye hiç
 * dokunmamış sayılarak yayın hükmünden geçirilir. Emin olunmayan bir kökün
 * anında yayınlanması SIFIR olmak zorundadır (sert kapı, taban değil); geriye
 * kalan "anında yayınlanan yanlış kök" yalnız motorun EMİN-ama-yanlış
 * kararlarıdır ve sayısı raporlanır.
 *
 * SAF: ağ yok, veritabanı yok. Yalnız okur.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { syncFromText } from "../src/lib/request-composer/sync";
import { requestPublishDisposition } from "../src/lib/request-understanding/publish-disposition";
import { talepoRootIds } from "../src/lib/request-decisions/category-membership-proof";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

type Klass =
  | "OK_SURE"
  | "OK_UNSURE"
  | "UNRESOLVED"
  | "WRONG_SURE"
  | "WRONG_UNSURE"
  | "NONE_OK"
  | "NONE_CLAIMED_SURE"
  | "NONE_CLAIMED_UNSURE"
  | "BLOCK_OK"
  | "BLOCK_LEAK"
  | "HELD";

/** Küçük sayı daha iyi. Aynı kademede sınıf değişimi "farklılaşma"dır. */
const RANK: Record<Klass, number> = {
  OK_SURE: 0,
  NONE_OK: 0,
  BLOCK_OK: 0,
  OK_UNSURE: 1,
  UNRESOLVED: 2,
  HELD: 2,
  NONE_CLAIMED_UNSURE: 3,
  WRONG_UNSURE: 3,
  NONE_CLAIMED_SURE: 4,
  WRONG_SURE: 4,
  BLOCK_LEAK: 4,
};

const here = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_PATH = path.join(
  here,
  "fixtures",
  "fresh-holdout-baseline-2026-11-27.json",
);

const ROOTS = new Set(talepoRootIds());

/**
 * Sayfanın `proposedCategoryId` sırasının kullanıcı dokunuşu OLMAYAN kolu.
 * Kilit / URL ipucu burada yoktur: ölçülen şey, kullanıcı hiçbir şeye
 * dokunmadan yayınlarsa talebin hangi kökle çıkacağıdır.
 */
function categoryAtPublish(text: string): {
  categoryId: string | null;
  sure: boolean;
  decision: "BLOCK" | "REVIEW" | "PUBLISH";
  /** Kullanıcı kategoriye dokunmadan gönderirse yayın hükmü. */
  untouchedDecision: "BLOCK" | "REVIEW" | "PUBLISH";
} {
  const state = syncFromText(null, text).state;
  const u = state.understanding;
  const disposition = requestPublishDisposition({
    requestScope: u.requestScope?.value,
    scopeConfidence: u.requestScope?.confidence,
    scopeEvidence: u.requestScope?.evidence,
    categoryEvidence: u.category?.evidence,
  });
  let categoryId: string | null = null;
  let sure = false;
  if (u.category.status === "CONFIDENT" && u.category.value) {
    categoryId = u.category.value;
    sure = true;
  } else if (state.categoryId) {
    categoryId = state.categoryId;
  } else if (u.category.status === "TENTATIVE" && u.category.value) {
    categoryId = u.category.value;
  }
  if (categoryId && !ROOTS.has(categoryId)) categoryId = null;
  const untouched = requestPublishDisposition({
    requestScope: u.requestScope?.value,
    scopeConfidence: u.requestScope?.confidence,
    scopeEvidence: u.requestScope?.evidence,
    categoryEvidence: u.category?.evidence,
    categoryDecision: u.category,
    publishedCategoryId: categoryId,
    categoryChosenByUser: false,
  });
  return {
    categoryId,
    sure,
    decision: disposition.decision,
    untouchedDecision: untouched.decision,
  };
}

/** Satır kimliği → kullanıcı dokunmadan gönderirse yayın hükmü. */
const untouchedById: Record<string, "BLOCK" | "REVIEW" | "PUBLISH"> = {};

function classify(id: string, text: string, expected: string): Klass {
  const accepted = new Set(expected.split("|"));
  const got = categoryAtPublish(text);
  untouchedById[id] = got.untouchedDecision;
  const held = got.decision !== "PUBLISH";
  const roots = [...accepted].filter((value) => ROOTS.has(value));

  if (accepted.has("BLOCK") && held) return "BLOCK_OK";
  if (roots.length === 0) {
    // Yalnız NONE ve/veya BLOCK kabul ediliyor.
    if (held) return accepted.has("BLOCK") ? "BLOCK_OK" : "NONE_OK";
    if (!accepted.has("NONE")) return "BLOCK_LEAK";
    if (!got.categoryId) return "NONE_OK";
    return got.sure ? "NONE_CLAIMED_SURE" : "NONE_CLAIMED_UNSURE";
  }
  if (held) return "HELD";
  if (!got.categoryId) return accepted.has("NONE") ? "NONE_OK" : "UNRESOLVED";
  if (accepted.has(got.categoryId)) return got.sure ? "OK_SURE" : "OK_UNSURE";
  return got.sure ? "WRONG_SURE" : "WRONG_UNSURE";
}

const measured: Record<string, Klass> = {};
const seenIds = new Set<string>();
for (const [id, text, expected] of FRESH_HOLDOUT_2026_11_27) {
  if (seenIds.has(id)) throw new Error(`yinelenen satır kimliği: ${id}`);
  seenIds.add(id);
  measured[id] = classify(id, text, expected);
}

function tally(source: Record<string, Klass>, prefix: string) {
  const counts: Partial<Record<Klass, number>> = {};
  for (const [id, klass] of Object.entries(source)) {
    if (!id.startsWith(prefix)) continue;
    counts[klass] = (counts[klass] ?? 0) + 1;
  }
  return counts;
}

function printTally(label: string, counts: Partial<Record<Klass, number>>) {
  const order = Object.keys(RANK) as Klass[];
  const parts = order
    .filter((klass) => counts[klass])
    .map((klass) => `${klass}=${counts[klass]}`);
  console.log(`${label}: ${parts.join(" · ")}`);
}

console.log("=== verify-fresh-holdout-routing-v1 ===");
console.log(`SATIR: ${Object.keys(measured).length}`);
printTally("AYAR YARISI (a-)", tally(measured, "a-"));
printTally("TUTULAN YARI (b-)", tally(measured, "b-"));

if (process.argv.includes("--write-baseline")) {
  const sorted = Object.fromEntries(
    Object.entries(measured).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.writeFileSync(
    BASELINE_PATH,
    JSON.stringify(
      {
        _not:
          "Olculen mevcut durum; onaylanmis hedef degildir. Yalniz degisimi yakalar. Sinir olcumden sonra yerlestirildi.",
        _olcum: "2026-11-27 ilk olcum; 2026-11-28 yeniden sayim: yasakli urun ve ilan bicimi kapisi 15 satiri BLOCK_LEAK -> BLOCK_OK yapti (iki yarinin BLOCK satirlari kapi tasariminda goruldu, bu satirlar icin tutulan yari artik bagimsiz degildir)",
        rows: sorted,
      },
      null,
      1,
    ) + "\n",
    "utf8",
  );
  console.log(`TABAN YAZILDI: ${path.basename(BASELINE_PATH)}`);
  process.exit(0);
}

if (!fs.existsSync(BASELINE_PATH)) {
  console.error("KIRMIZI — taban dosyası yok; --write-baseline ile üretin.");
  process.exit(1);
}

const baseline = (
  JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) as {
    rows: Record<string, Klass>;
  }
).rows;

const textById = new Map(
  FRESH_HOLDOUT_2026_11_27.map(([id, text]) => [id, text] as const),
);
const worse: string[] = [];
const better: string[] = [];
const moved: string[] = [];
const unknownRows: string[] = [];

for (const [id, klass] of Object.entries(measured)) {
  const before = baseline[id];
  if (!before) {
    unknownRows.push(id);
    continue;
  }
  if (before === klass) continue;
  const line = `${id} "${textById.get(id)}": ${before} → ${klass}`;
  if (RANK[klass] > RANK[before]) worse.push(line);
  else if (RANK[klass] < RANK[before]) better.push(line);
  else moved.push(line);
}
const missingRows = Object.keys(baseline).filter((id) => !(id in measured));

for (const line of worse) console.log(`KÖTÜLEŞTİ  ${line}`);
for (const line of better) console.log(`İYİLEŞTİ   ${line}`);
for (const line of moved) console.log(`DEĞİŞTİ    ${line}`);
for (const id of unknownRows) console.log(`TABANDA YOK ${id}`);
for (const id of missingRows) console.log(`SETTE YOK   ${id}`);

const silentWrong = Object.values(measured).filter(
  (klass) =>
    klass === "WRONG_SURE" ||
    klass === "WRONG_UNSURE" ||
    klass === "NONE_CLAIMED_SURE" ||
    klass === "NONE_CLAIMED_UNSURE",
).length;
console.log(`MOTORUN YANLIŞ KÖKÜ (emin + emin değil): ${silentWrong}`);

/**
 * ONAYSIZ YAYIN KURALI — sert kapı.
 *
 * Emin olunmayan kök (ipucu yolu ya da TENTATIVE karar) kullanıcı dokunmadan
 * ANINDA yayınlanamaz. Bu bir taban değil, kuralın kendisidir: sıfırdan
 * farklı her sayı kuralın delindiğini gösterir.
 */
const UNSURE: ReadonlySet<Klass> = new Set<Klass>([
  "OK_UNSURE",
  "WRONG_UNSURE",
  "NONE_CLAIMED_UNSURE",
]);
const WRONG: ReadonlySet<Klass> = new Set<Klass>([
  "WRONG_SURE",
  "WRONG_UNSURE",
  "NONE_CLAIMED_SURE",
  "NONE_CLAIMED_UNSURE",
]);
const unsureInstant = Object.entries(measured).filter(
  ([id, klass]) => UNSURE.has(klass) && untouchedById[id] === "PUBLISH",
);
const instantWrong = Object.entries(measured).filter(
  ([id, klass]) => WRONG.has(klass) && untouchedById[id] === "PUBLISH",
);
const heldForConfirmation = Object.entries(measured).filter(
  ([id, klass]) => UNSURE.has(klass) && untouchedById[id] === "REVIEW",
);
console.log(
  `ONAYSIZ YAYIN: emin olunmayan kök anında yayınlanan=${unsureInstant.length} (kural: 0) · ` +
    `onay ya da inceleme bekleyen=${heldForConfirmation.length} · ` +
    `anında yayınlanan yanlış kök=${instantWrong.length}`,
);
for (const [id] of unsureInstant) {
  console.log(`KURAL DELİNDİ ${id} "${textById.get(id)}"`);
}

const violations =
  worse.length +
  better.length +
  moved.length +
  unknownRows.length +
  missingRows.length +
  unsureInstant.length + instantWrong.length;
if (violations > 0) {
  console.error(
    `KIRMIZI — ${violations} ihlal (kötüleşen ${worse.length}, iyileşen ${better.length}, değişen ${moved.length}). ` +
      "İyileşme gerçekse tabanı --write-baseline ile bilerek yenileyin.",
  );
  process.exit(1);
}
console.log("YEŞİL — taze cümle tabanı korunuyor.");
