/**
 * YALIN "HOPARLÖR" TEKNOLOJİYE GİDER (kurucu kararı, 2026-12-04).
 *
 * Ölçüldü: "hoparlör" taksonomide yalnız otomotiv yaprağıydı (araç multimedya
 * parçası). Bluetooth hoparlör arayan kişi emin biçimde oto yedek parça
 * tedarikçisine gidiyor, "lg hoparlör" hiçbir kategoriye bağlanmıyordu.
 *
 * Karar: yalın yazım ses sistemidir ve teknolojiye gider, soru sorulmaz. Araç
 * bağlamıyla yazan ("oto hoparlör", "araç hoparlörü", "araba için hoparlör",
 * araç markasıyla) otomotivde kalır. Çakışma taksonomide gerçektir ve karar
 * belirsizlik tablosunda yazılıdır.
 *
 * Kart yolu sayfanın kullandığı tek kurucudan okunur. Model ve veritabanı
 * çağrılmaz. Run: npx tsx scripts/verify-bare-speaker-route-v1.ts
 */
import assert from "node:assert/strict";

import { namesVehicleSpeaker } from "../src/lib/ai/parser/category";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { listTaxonomyAliasCandidates } from "../src/lib/taxonomy/registry";
import { ambiguityRuleFor } from "../src/lib/taxonomy/routing-ambiguity-policy";
import { produceRequestView } from "./lib/request-view-v1";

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

const cache = new Map<string, string>();
function root(text: string): string {
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const made = produceRequestView(text).root;
  cache.set(text, made);
  return made;
}
const wrong = (texts: readonly string[], expected: string) => texts.filter((text) => root(text) !== expected).map((text) => `${text} → ${root(text) || "-"}`);

/* 1 — yalın yazım teknolojidir. */
const BARE = ["hoparlör arıyorum", "hoparlör 5000 tl istanbul", "parti hoparlörü 10000 tl", "ev için hoparlör", "2 adet hoparlör lazım"];
check("a bare speaker goes to technology", wrong(BARE, "technology").length === 0, wrong(BARE, "technology").join(" | "));

/* 2 — perakende markasıyla da teknolojidir; kurucunun gördüğü "lg hoparlör" artık kategorisiz kalmaz. */
const BRANDED = ["lg hoparlör arıyorum", "jbl hoparlör arıyorum", "samsung hoparlör 3000 tl", "sony hoparlör ankara"];
check("a speaker with a retail brand goes to technology", wrong(BRANDED, "technology").length === 0, wrong(BRANDED, "technology").join(" | "));

/* 3 — araç bağlamıyla yazan otomotivde kalır. */
const VEHICLE = ["oto hoparlör arıyorum", "araç hoparlörü arıyorum", "araba için hoparlör arıyorum", "arabama hoparlör lazım", "bmw hoparlör", "pioneer oto hoparlör"];
check("a speaker written with a vehicle stays in automotive", wrong(VEHICLE, "automotive").length === 0, wrong(VEHICLE, "automotive").join(" | "));

/* 4 — "oto" bütün sözcüktür: "otomatik" araç bağlamı değildir. */
check("the word otomatik is not a vehicle context", root("otomatik kapanan hoparlör") === "technology" && !namesVehicleSpeaker("otomatik kapanan hoparlör"), `otomatik kapanan hoparlör → ${root("otomatik kapanan hoparlör")}`);
check(
  "the vehicle context is read with its case endings and only next to a speaker",
  namesVehicleSpeaker("arabama hoparlör") && namesVehicleSpeaker("Aracıma hoparlör taktıracağım") && namesVehicleSpeaker("hoparlör araba için") &&
    !namesVehicleSpeaker("araba için klima") && !namesVehicleSpeaker("hoparlör arıyorum"),
);

/* 5 — kendi yaprağı olan ad aynen kalır; hizmet hizmete gider. */
const bluetooth = understandRequest({ rawInput: "bluetooth hoparlör arıyorum" } as never).category;
check("the bluetooth speaker leaf is still a sure technology claim", bluetooth.value === "technology" && bluetooth.status === "CONFIDENT", `${bluetooth.value} ${bluetooth.status}`);
check("a speaker repair is still a service", root("hoparlör tamiri") === "services", `hoparlör tamiri → ${root("hoparlör tamiri")}`);

/* 6 — çakışma taksonomide gerçektir ve karar tabloda yazılıdır. */
const owners = [...new Set(listTaxonomyAliasCandidates("hoparlör").nodes.map((node) => node.categoryId))].sort();
const rule = ambiguityRuleFor("hoparlör");
check(
  "the conflict is real in the taxonomy and the decision is written in the policy table",
  owners.join(",") === "automotive,technology" && rule?.policy === "EXACT_ROUTE" && rule.routeTo === "technology" && [...rule.categoryIds].sort().join(",") === "automotive,technology",
  `${owners.join(",")} | ${rule?.policy} ${rule?.routeTo}`,
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
