/**
 * "UZAKTAN" CEVABI TALEPLE BİRLİKTE YAŞAR — DOĞRULAYICI (kurucu, 2026-12-13).
 *
 * Canlıda ölçülen hata: "web sitesi yaptırmak istiyorum" talebinde konuma
 * "Uzaktan" denip metin "araba arıyorum" yapıldığında kart "Konum: Uzaktan"
 * gösterdi ve talep konum sorulmadan yayına hazır sayıldı. Aynı taşınma
 * buzdolabı ve kiralık daire için 7 Aralık kodunda da ölçüldü.
 *
 * NEYİ ÖLÇER:
 *  R1 uzaktan verilemeyen talebe geçince "Uzaktan" şehri ve "remote" kipi düşer.
 *  R2 uzaktan verilebilen talebe geçince cevap kalır.
 *  R3 gerçek il adı kategori değişse de kalır (şehir rahatlığı bozulmaz).
 *  R4 kullanıcının az önce seçtiği "Uzaktan" silinmez.
 *  R5 zincir: web sitesi → araba → ev temizliği sonunda da temizdir.
 *  R6 kural, "Uzaktan" seçeneğinin sunulduğu yerden dar değildir.
 *  R7 sayfa aynı kuralla kendi taslak cevabını da düşürür (kaynak kapısı).
 *
 * Sayfanın ekrandaki davranışını ölçmez; o, gerçek tarayıcıda görülür.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { isRemoteLocationAnswer, remoteLocationAllowed } from "../src/lib/request-composer/remote-location";
import { syncFromBrowse, syncFromText } from "../src/lib/request-composer/sync";
import type { CanonicalRequestState } from "../src/lib/request-composer/types";
import { isRemoteEligibleService } from "../src/lib/request-composer/v2/question-profiles";

const START = "web sitesi yaptırmak istiyorum";

/** Uzaktan verilemeyen talepler: taşınan "Uzaktan" düşmelidir. */
const NOT_REMOTE = [
  "araba arıyorum",
  "buzdolabı arıyorum",
  "Kadıköy'de 2+1 kiralık daire arıyorum",
  "ev temizliği hizmeti arıyorum",
  "elektrikçi arıyorum",
  "evden eve nakliyat arıyorum",
  "nikah şekeri arıyorum",
  "1000 adet kartvizit bastırmak istiyorum",
];

/** Uzaktan verilebilen talepler: cevap kalmalıdır. */
const REMOTE_OK = [
  "web sitesi yaptırmak istiyorum kurumsal",
  "logo tasarımı yaptırmak istiyorum",
  "çeviri hizmeti arıyorum",
  "muhasebeci arıyorum",
  "özel matematik dersi",
];

let total = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  total += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "ok  " : "FAIL"} — ${name}${!ok && detail ? `: ${detail}` : ""}`);
}

const valueOf = (state: CanonicalRequestState, key: string) =>
  state.fields[key]?.kind === "VALUE" ? String(state.fields[key]!.value ?? "") : "";
const holdsRemote = (state: CanonicalRequestState) =>
  isRemoteLocationAnswer(valueOf(state, "city")) || isRemoteLocationAnswer(valueOf(state, "locationMode"));

function withRemote(text: string): CanonicalRequestState {
  let state = syncFromText(null, text).state;
  state = syncFromBrowse(state, { key: "city", value: "Uzaktan", isAny: false }).state;
  state = syncFromBrowse(state, { key: "locationMode", value: "remote", isAny: false }).state;
  return state;
}

function main(): void {
  const start = withRemote(START);
  check("R0 başlangıç: web sitesi talebinde \"Uzaktan\" seçilebilir ve durumda durur",
    start.categoryId === "services" && valueOf(start, "city") === "Uzaktan" && valueOf(start, "locationMode") === "remote",
    `${start.categoryId} city=${valueOf(start, "city")} mode=${valueOf(start, "locationMode")}`);

  const r1 = NOT_REMOTE.filter((text) => holdsRemote(syncFromText(start, text).state));
  check(`R1 uzaktan verilemeyen talepte "Uzaktan" düşer (${NOT_REMOTE.length} cümle)`, r1.length === 0, r1.join(" | "));

  const r2 = REMOTE_OK.filter((text) => {
    const next = syncFromText(start, text).state;
    return valueOf(next, "city") !== "Uzaktan" || valueOf(next, "locationMode") !== "remote";
  });
  check(`R2 uzaktan verilebilen talepte cevap kalır (${REMOTE_OK.length} cümle)`, r2.length === 0, r2.join(" | "));

  const withCity = syncFromBrowse(syncFromText(null, START).state, { key: "city", value: "İstanbul", isAny: false }).state;
  const r3 = ["buzdolabı arıyorum", "ev temizliği hizmeti arıyorum", "araba arıyorum"].filter(
    (text) => valueOf(syncFromText(withCity, text).state, "city") !== "İstanbul",
  );
  check("R3 gerçek il adı talep değişse de kalır", valueOf(withCity, "city") === "İstanbul" && r3.length === 0, r3.join(" | "));

  const software = withRemote("mobil uygulama yaptırmak istiyorum");
  const softwareNext = syncFromText(software, "mobil uygulama yaptırmak istiyorum ios ve android").state;
  check("R4 az önce seçilen \"Uzaktan\" silinmez (hizmet ve yazılım projesi)",
    holdsRemote(start) && holdsRemote(software) && valueOf(softwareNext, "city") === "Uzaktan",
    `yazılım: ${software.categoryId} city=${valueOf(softwareNext, "city")}`);

  const chain = syncFromText(syncFromText(start, "araba arıyorum").state, "ev temizliği hizmeti arıyorum").state;
  check("R5 zincir sonunda da temizdir: web sitesi → araba → ev temizliği", !holdsRemote(chain),
    `city=${valueOf(chain, "city")} mode=${valueOf(chain, "locationMode")}`);

  /* "Uzaktan" seçeneği hizmet ve sağlıkta, ürün türü uzaktan verilebilir
     sayıldığında sunulur (option-providers). Kural bundan dar olamaz. */
  const offered = [...REMOTE_OK, START].filter((text) => {
    const state = syncFromText(null, text).state;
    const offeredHere = (state.categoryId === "services" || state.categoryId === "health") &&
      isRemoteEligibleService(valueOf(state, "serviceType") || valueOf(state, "productType"));
    return offeredHere && !remoteLocationAllowed({ categoryId: state.categoryId, understanding: state.understanding, fields: state.fields });
  });
  const refused = NOT_REMOTE.filter((text) => {
    const state = syncFromText(null, text).state;
    return remoteLocationAllowed({ categoryId: state.categoryId, understanding: state.understanding, fields: state.fields });
  });
  check("R6 kural sunulan seçenekten dar değil, ürün talebinde de açık değil",
    offered.length === 0 && refused.length === 0, `dar: ${offered.join(" | ")} · açık: ${refused.join(" | ")}`);

  const page = readFileSync(path.join(process.cwd(), "src/app/talep/page.tsx"), "utf8");
  const block = page.slice(page.indexOf("\"UZAKTAN\" CEVABI TALEBE AİTTİR"), page.indexOf("const catalogProductQuestions"));
  check("R7 sayfa aynı kuralla taslak şehri ve konum kipini düşürür",
    block.length > 0 &&
      block.includes("questionRoutingReady") &&
      block.includes("remoteLocationAllowed(") &&
      block.includes("isRemoteLocationAnswer(commonDraft.city)") &&
      /setCommonDraft\([^)]*\)\s*=>[^;]*city: ""/.test(block.replace(/\n/g, " ")) &&
      block.includes("delete rest.locationMode") &&
      block.includes("setCityTouched(false)"));

  console.log(failures.length ? `FAILED ${failures.length} / ${total}` : `PASSED ${total} / ${total}`);
  if (failures.length) process.exitCode = 1;
}

main();
