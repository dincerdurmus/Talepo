/**
 * KURAL MOTORU EMİN DEĞİLKEN YAPAY ZEKÂ ÇOK EMİNSE KÖK ONUNDUR (kurucu,
 * 2026-12-06: "yapay zekâ karar versin").
 *
 * Ölçüm (taze 300 cümle, `audit-request-understanding-v1` + canlı
 * `/api/request-route`): kural motoru emin değilken yapay zekâ "çok emin"
 * dediği 50 cümlenin 47'sinde haklı, kural motoru 4'ünde. Kurucu bu durumda
 * sorunun sorulmamasını ve kökün yapay zekânın olmasını seçti.
 *
 * Bu kapı güven sınırını ölçer:
 *   A  "yüksek" imzası ayrı anahtarla üretilir; kök imzası onun yerine geçemez
 *   B  yayın dayanağı: imzalı yüksek karar yayını tutmaz, imzasız tutar
 *   C  sunucu bağlantısı: motor EMİNSE yapay zekâ onu ezemez, yayınlanan kök
 *      yapay zekânın kökü olmalıdır
 *   D  sayfa bağlantısı: karar yalnız imza varken uygulanır
 * Her kapı için kusur üretilir ve kapının kırmızıya döndüğü gösterilir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "ci-only-not-a-real-secret-0123456789";

import { isPublishedCategoryBacked } from "../src/lib/request-understanding/publish-disposition";
import {
  signRouteVerdict,
  signRouteVerdictHigh,
  verifyRouteVerdict,
  verifyRouteVerdictHigh,
} from "../src/server/request-understanding/ai-route-core";

const ROOT = join(__dirname, "..");
const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p: string) => strip(readFileSync(join(ROOT, p), "utf8"));

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}`);
  }
}

const text = "jeneratör 100 kva sessiz kabinli";

console.log("A) Yüksek güven ayrı imzalanır");
ok("yüksek imza kendi doğrulayıcısından geçer", verifyRouteVerdictHigh(text, "machinery", signRouteVerdictHigh(text, "machinery")));
ok("kök imzası yüksek imza yerine geçemez", !verifyRouteVerdictHigh(text, "machinery", signRouteVerdict(text, "machinery")));
ok("yüksek imza başka köke taşınamaz", !verifyRouteVerdictHigh(text, "furniture", signRouteVerdictHigh(text, "machinery")));
ok("yüksek imza başka cümleye taşınamaz", !verifyRouteVerdictHigh("baza başlık set", "machinery", signRouteVerdictHigh(text, "machinery")));
ok("kök imzası eskisi gibi çalışır", verifyRouteVerdict(text, "machinery", signRouteVerdict(text, "machinery")));

console.log("B) Yayın dayanağı");
const unknownDecision = { value: null, status: "UNKNOWN" };
ok(
  "imzalı yüksek karar yayını bekletmez",
  isPublishedCategoryBacked({ categoryDecision: unknownDecision, publishedCategoryId: "machinery", categoryDecidedByAi: true }),
);
ok(
  "karar yoksa motor emin değilken yayın dayanaksızdır",
  !isPublishedCategoryBacked({ categoryDecision: unknownDecision, publishedCategoryId: "machinery" }),
);

const schema = read("src/server/request/request-schema.ts");
const route = read("src/app/api/request-route/route.ts");
const page = read("src/app/talep/page.tsx");

console.log("C) Sunucu bağlantısı");
const serverGate = (src: string) =>
  /verifyRouteVerdictHigh\(aiRouteText, aiRoute\.categoryId, aiRoute\.highSignature\)/.test(src) &&
  /categoryDecidedByAi:\s*aiCategoryHighVerified &&\s*aiRoute !== null &&\s*understood\.category\.status !== "CONFIDENT" &&\s*aiRoute\.categoryId === categorySlug/.test(src);
ok("sunucu yüksek imzayı doğrular, emin motoru ezmez, kök eşleşmeli", serverGate(schema));
const routeGate = (src: string) =>
  /highSignature: verdict\.categoryId && verdict\.confidence === "high" \? signRouteVerdictHigh\(text, verdict\.categoryId\) : null/.test(src);
ok("uç yüksek imzayı yalnız model \"high\" dediğinde üretir", routeGate(route));

console.log("D) Sayfa bağlantısı");
const pageGate = (src: string) =>
  /const categoryDecidedByAi =\s*aiCategoryDecision\.kind === "propose" &&\s*Boolean\(aiRouteReading\?\.highSignature\)/.test(src) &&
  /categoryDecidedByAi && aiCategoryDecision\.kind === "propose" \? aiCategoryDecision\.categoryId : ruleActiveCategoryId/.test(src);
ok("sayfa kararı yalnız imza varken uygular ve kökü yapay zekânınkine çevirir", pageGate(page));

console.log("M) Mutasyonlar");
ok(
  "emin motor kontrolü kalkarsa C kırmızı",
  !serverGate(schema.replace(/\s*understood\.category\.status !== "CONFIDENT" &&/, "")),
);
ok("uç her güvende imzalarsa C kırmızı", !routeGate(route.replace('verdict.confidence === "high" ? ', "true ? ")));
ok("sayfa imzayı sormazsa D kırmızı", !pageGate(page.replace("Boolean(aiRouteReading?.highSignature)", "true")));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
