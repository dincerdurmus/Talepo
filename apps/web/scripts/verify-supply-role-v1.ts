/**
 * SATICI GİBİ GÖRÜNEN CÜMLEDE İKİ SEÇENEK (kurucu, 2026-12-02).
 *
 * "Ev sahibi ya da ürün satmaya çalışan kişileri gördüğümüz zaman uyaralım:
 * ürünün sahibi misiniz, yoksa sahibinden satılık mı arıyorsunuz? Ev
 * sahibiyim derse ilana aldırmayalım. Öbürünü seçerse ya cümleyi
 * değiştirtelim ya da o şekilde ilana girecekse incelemeye düşsün."
 *
 * Ölçülen: anlama, yayın hükmü, sunucu kapısı, cümle önerisi ve sayfanın
 * bunları gerçekten bağladığı. Saf: ağ yok, veritabanı yok.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { requestPublishDisposition, SUPPLY_BUYER_CLAIMED } from "../src/lib/request-understanding/publish-disposition";
import { parseCreateRequestInput, RequestValidationError } from "../src/server/request/request-schema";
import { syncFromText } from "../src/lib/request-composer/sync";
import { buyerRewriteFor } from "../src/lib/request-composer/v2/supply-role";
import { OUT_OF_SCOPE_SUPPLY_NOTICE } from "../src/lib/request-composer/v2/publish-readiness";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

const SELLER = ["sahibinden kiralık ev", "kiralık dairem var", "arabamı satıyorum"];

/* S1: cevap yokken satıcı cümlesi kapsam dışıdır; "arıyorum" cevabıyla talep gibi okunur. */
{
  const wrong = SELLER.flatMap((text) => {
    const plain = understandRequest({ rawInput: text }).requestScope;
    const buyer = understandRequest({ rawInput: text, supplyRole: "BUYER" }).requestScope;
    return plain.value === "UNSUPPORTED_SUPPLY" && buyer.value === "DEMAND" && buyer.evidence.includes(SUPPLY_BUYER_CLAIMED)
      ? [] : [`${text}: ${plain.value} / ${buyer.value} ${buyer.evidence.join(",")}`];
  });
  check("S1 a seller sentence reads as a request only after the person says they are looking", wrong.length === 0, wrong.join(" | "));
}

/* S2: cevap yasaklı ürünü ve talep olan cümleyi değiştirmez. */
{
  const prohibited = understandRequest({ rawInput: "kaçak sigara satıyorum", supplyRole: "BUYER" }).requestScope.value;
  const demand = understandRequest({ rawInput: "kiralık ev arıyorum", supplyRole: "BUYER" }).requestScope;
  check("S2 the answer does not touch a prohibited item or a plain request",
    prohibited === "UNSUPPORTED_PROHIBITED" && demand.value === "DEMAND" && !demand.evidence.includes(SUPPLY_BUYER_CLAIMED),
    `${prohibited} / ${demand.evidence.join(",")}`);
}

/* S3: yayın hükmü. Cevap yalnız satıcı engelini incelemeye çevirir; hiçbir şeyi yayınlatmaz. */
{
  const base = { scopeEvidence: ["supply-side-disposal"], scopeConfidence: 0.9 };
  const block = requestPublishDisposition({ ...base, requestScope: "UNSUPPORTED_SUPPLY" }).decision;
  const review = requestPublishDisposition({ ...base, requestScope: "UNSUPPORTED_SUPPLY", supplyRole: "BUYER" });
  const pharmacy = requestPublishDisposition({ ...base, requestScope: "UNSUPPORTED_PHARMACY", supplyRole: "BUYER" }).decision;
  check("S3 a looking answer turns the seller block into review and nothing else",
    block === "BLOCK" && review.decision === "REVIEW" && review.evidence.includes(SUPPLY_BUYER_CLAIMED) && pharmacy === "BLOCK",
    `${block} / ${review.decision} / ${pharmacy}`);
}

/* S4: sunucu kapısı. Cevapsız satıcı cümlesi reddedilir; "arıyorum" cevabıyla kayıt incelemede bekler. */
{
  const body = (extra: Record<string, unknown>) => ({
    title: "Kiralık ev, Kadıköy",
    description: "sahibinden kiralık ev",
    rawInput: "sahibinden kiralık ev",
    category: { slug: "real-estate", name: "Emlak" },
    budget: "30000",
    city: "İstanbul / Kadıköy",
    district: "Kadıköy",
    ...extra,
  });
  let blocked = "";
  try {
    parseCreateRequestInput(body({}));
  } catch (error) {
    blocked = error instanceof RequestValidationError ? error.issues.join(" ") : String(error);
  }
  let held: string[] = [];
  let heldError = "";
  try {
    held = parseCreateRequestInput(body({ supplyRole: "BUYER" })).publishHold?.evidence ?? [];
  } catch (error) {
    heldError = error instanceof RequestValidationError ? error.issues.join(" ") : String(error);
  }
  let forged = "";
  try {
    parseCreateRequestInput(body({ supplyRole: "OWNER" }));
  } catch (error) {
    forged = error instanceof RequestValidationError ? error.issues.join(" ") : String(error);
  }
  check("S4 the server blocks a seller sentence without the answer and holds it for review with it",
    blocked.includes(OUT_OF_SCOPE_SUPPLY_NOTICE) && held.includes(SUPPLY_BUYER_CLAIMED) && !heldError && forged.includes(OUT_OF_SCOPE_SUPPLY_NOTICE),
    `cevapsız: ${blocked || "geçti"} / arıyorum: ${heldError || held.join(",") || "bekletilmedi"} / başka değer: ${forged || "geçti"}`);
}

/* S5: cümle önerisi yalnız talebe dönüşen cümlede verilir. */
{
  const rewrite = buyerRewriteFor("sahibinden kiralık ev");
  const none = buyerRewriteFor("arabamı satıyorum");
  check("S5 the rewrite is offered only when it really reads as a request",
    rewrite === "sahibinden kiralık ev arıyorum" && none === null, `${rewrite} / ${none}`);
}

/* S6: ekrandaki anlama cevapla kategoriyi ve konuyu kurar. */
{
  const state = syncFromText(null, "sahibinden kiralık ev", { supplyRole: "BUYER" }).state;
  check("S6 the screen builds the request once the person says they are looking",
    state.understanding.requestScope.value === "DEMAND" && state.categoryId === "real-estate",
    `${state.understanding.requestScope.value} ${state.categoryId}`);
}

/* S7: sayfa soruyu çizer, cevabı anlamaya ve yayına taşır, cümle değişince cevabı siler. */
{
  const page = readFileSync(join(process.cwd(), "src/app/talep/page.tsx"), "utf8");
  const hook = readFileSync(join(process.cwd(), "src/hooks/useHybridRequestComposer.ts"), "utf8");
  const missing = [
    [/<SupplyRoleQuestion/u, "soru çizilmiyor"],
    [/if \(answer === "BUYER"\) hybrid\.setSupplyRole\(\{ role: "BUYER", text: requestText\.trim\(\) \}\)/u, "cevap anlamaya gitmiyor"],
    [/supplyRole: supplyAnswer === "BUYER" \? "BUYER" : undefined/u, "cevap yayına gitmiyor"],
    [/supplyAnswerState && supplyAnswerState\.text === requestText\.trim\(\) \? supplyAnswerState\.answer : null/u, "cümle değişince cevap düşmüyor"],
    [/supplyAnswer: supplyAnswer === "BUYER"/u, "üyelik dönüşünde cevap kayboluyor"],
    [/role && role\.text === raw\.trim\(\) \? \{ supplyRole: role\.role, force: true \}/u, "kanca cevabı cümlesine bağlamıyor"],
  ].filter(([pattern]) => !(pattern as RegExp).test(`${page}\n${hook}`)).map(([, label]) => label as string);
  check("S7 the page asks, carries the answer and forgets it when the sentence changes", missing.length === 0, missing.join(" | "));
}

if (failures.length) {
  console.error(`verify-supply-role-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-supply-role-v1: ${passed} passed / 0 failed`);
