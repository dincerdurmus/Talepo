/**
 * Phase 2 verifier — question scheduler, entity roles, publish readiness, scenarios.
 */
import assert from "node:assert/strict";

import { syncFromText } from "../src/lib/request-composer/sync";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import {
  selectFocusedQuestions,
  scheduleComposerQuestions,
} from "../src/lib/request-composer/v2/focused-questions";
import {
  isInvalidBrandCandidate,
  isInvalidModelCandidate,
  sanitizeFactRoles,
} from "../src/lib/request-composer/v2/entity-roles";
import { computeComposerPublishReadiness } from "../src/lib/request-composer/v2/publish-readiness";
import { isFieldSatisfied } from "../src/lib/request-composer/v2/question-scheduler";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";

function factsMap(text: string) {
  const { state } = syncFromText(null, text);
  const facts = buildUnderstoodFacts(state);
  const byKey = Object.fromEntries(facts.map((f) => [f.key, f.displayValue]));
  return { state, facts, byKey, categoryId: state.categoryId };
}

function scheduleFor(text: string, values: Record<string, string> = {}) {
  const { state } = syncFromText(null, text);
  const hybrid = resolveHybridQuestions(state);
  const needType =
    state.fields.needType?.kind === "VALUE"
      ? String(state.fields.needType.value ?? "")
      : null;
  const locCity = state.understanding.location?.city?.value?.trim();
  const locDistrict = state.understanding.location?.district?.value?.trim();
  const reComplete =
    state.categoryId === "real-estate"
      ? Boolean(locCity && locDistrict)
      : undefined;
  return scheduleComposerQuestions({
    categoryId: state.categoryId ?? "technology",
    needType,
    candidates: hybrid.candidates,
    values: {
      quantity: values.quantity,
      city: values.city ?? locCity,
      budget: values.budget,
      delivery: values.delivery,
      ...values,
    },
    realEstateLocationComplete: values.city?.includes("/")
      ? true
      : reComplete,
  });
}

let failed = 0;
let passed = 0;

function check(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(error);
  }
}

check("entity: category word is not brand", () => {
  assert.equal(isInvalidBrandCandidate("matbaa"), true);
  assert.equal(isInvalidBrandCandidate("Arçelik"), false);
});

check("entity: quantity phrase is not model", () => {
  assert.equal(
    isInvalidModelCandidate({
      model: "5000 broşür",
      brand: null,
      productType: "broşür",
    }),
    true,
  );
});

check("entity: brand≠model dedupe", () => {
  const cleaned = sanitizeFactRoles({
    brand: "Arçelik",
    model: "Arçelik",
    productType: "Televizyon",
  });
  assert.equal(cleaned.model, null);
});

check("scheduler: max 3 visible, more critical remain", () => {
  const schedule = scheduleFor("Arçelik 55 inç televizyon arıyorum");
  assert.ok(schedule.visible.length <= 3);
  assert.ok(
    schedule.remainingCriticalCount + schedule.remainingOptionalCount >=
      schedule.visible.length,
  );
  assert.equal(schedule.canEnterReview, false);
});

check("scheduler: answered quantity not re-asked (printing)", () => {
  const schedule = scheduleFor("Matbaa için 5000 broşür baskısı istiyorum", {
    quantity: "5000",
  });
  assert.ok(!schedule.visible.some((q) => q.fieldKey === "quantity"));
  assert.ok(
    !schedule.blockingFieldKeys.includes("quantity") ||
      schedule.blockingFieldKeys.filter((k) => k === "quantity").length === 0,
  );
});

/**
 * ÖNCE BÜTÇE + KONUM, SONRA DETAY (kurucu, 2026-09-12).
 * Bütçe/konum açıkken görünen küme yalnız onlardır; kapanınca kategori
 * soruları "Talebi detaylandır" başlığıyla gelir. Metinde yazılmış konum
 * ilk aşamayı atlatır.
 */
check("scheduler: essentials phase shows only budget/city while they are open", () => {
  const schedule = scheduleFor("Arçelik 55 inç televizyon arıyorum");
  assert.equal(schedule.phase, "essentials");
  assert.ok(schedule.visible.length >= 1);
  assert.ok(
    schedule.visible.every((q) => q.importance === "publish_required"),
    `beklenen yalnız publish_required, alınan ${schedule.visible.map((q) => q.fieldKey).join(",")}`,
  );
  assert.ok(schedule.visible.some((q) => q.fieldKey === "budget"));
  assert.ok(schedule.visible.some((q) => q.fieldKey === "city"));
  /* 2026-11-30: ürün köklerinde zorunlu bilgi artık üç (miktar da yayın
     kapısı); "iki bilgi yeterli" başlığı doğru olmaktan çıktı. */
  assert.equal(schedule.phaseHeading, "Talebin gerekli bilgilerini tamamla");
});

check("scheduler: detail phase opens after budget and city are answered", () => {
  /* 2026-11-30 kurucu: miktar da yayın kapısı; zorunlular üçü birden. */
  const schedule = scheduleFor("Arçelik 55 inç televizyon arıyorum", {
    budget: "25000",
    city: "İstanbul / Kadıköy",
    quantity: "1 adet",
  });
  assert.equal(schedule.phase, "detail");
  assert.ok(!schedule.visible.some((q) => q.importance === "publish_required"));
  assert.equal(schedule.phaseHeading, "Talebi detaylandır, daha gerçek teklif al");
});

check("scheduler: city written in the text (budget answered) skips the essentials phase", () => {
  const schedule = scheduleFor(
    "Arçelik 55 inç televizyon arıyorum, İstanbul Kadıköy, bütçem 25 bin",
    { budget: "25000", quantity: "1 adet" },
  );
  assert.ok(!schedule.visible.some((q) => q.fieldKey === "budget"));
  assert.ok(!schedule.visible.some((q) => q.fieldKey === "city"));
  assert.equal(schedule.phase, "detail");
});

/**
 * YAZDIĞINI SORMA — otomotiv (kurucu, 2026-09-12). Metindeki mevsim ve
 * parça-araç yılı kanonik alana bağlanır; lastik akışına genel ürün
 * soruları girmez.
 */
check("automotive: 'kışlık' binds tireSeason from text", () => {
  const { state } = syncFromText(null, "205/55 R16 kışlık 4 adet lastik arıyorum");
  assert.equal(state.categoryId, "automotive");
  assert.equal(state.fields.tireSeason?.kind, "VALUE");
  assert.equal(String(state.fields.tireSeason?.value), "Kış");
  assert.equal(state.fields.tireSeason?.provenance, "EXPLICIT_TEXT");
  const summer = syncFromText(null, "Yazlık lastik arıyorum 195/65 R15").state;
  assert.equal(String(summer.fields.tireSeason?.value), "Yaz");
  const all = syncFromText(null, "Dört mevsim lastik arıyorum").state;
  assert.equal(String(all.fields.tireSeason?.value), "Dört mevsim");
});

check("automotive: part request year becomes partVehicleYear", () => {
  const { state } = syncFromText(null, "Renault Clio 2015 arka tampon arıyorum");
  assert.equal(state.categoryId, "automotive");
  assert.equal(state.fields.partVehicleYear?.kind, "VALUE");
  assert.equal(String(state.fields.partVehicleYear?.value), "2015");
  assert.equal(state.fields.partVehicleYear?.provenance, "EXPLICIT_TEXT");
  const schedule = scheduleFor("Renault Clio 2015 arka tampon arıyorum", {
    budget: "5000",
    city: "İstanbul / Kadıköy",
  });
  assert.ok(!schedule.visible.some((q) => q.fieldKey === "partVehicleYear"));
});

check("automotive: tire flow does not ask product condition or model", () => {
  const schedule = scheduleFor("Araba lastiği arıyorum", {
    budget: "5000",
    city: "İstanbul / Kadıköy",
  });
  assert.equal(schedule.phase, "detail");
  const keys = schedule.visible.map((q) => q.fieldKey);
  assert.ok(!keys.includes("condition"), `condition soruldu: ${keys.join(",")}`);
  assert.ok(!keys.includes("model"), `model soruldu: ${keys.join(",")}`);
  const profileKeys = listProfilesForCategory({
    categoryId: "automotive",
    needType: "tire",
    productType: "Lastik",
  }).map((p) => p.fieldKey);
  assert.ok(!profileKeys.includes("condition"), profileKeys.join(","));
  assert.ok(!profileKeys.includes("model"), profileKeys.join(","));
  assert.ok(profileKeys.includes("tireSize"), profileKeys.join(","));
});

check("automotive: '800 bine kadar' is a written budget and is not re-asked", () => {
  const { state } = syncFromText(null, "Hatasız ikinci el SUV arıyorum 800 bine kadar");
  assert.equal(state.categoryId, "automotive");
  assert.equal(
    state.fields.budget?.kind,
    "VALUE",
    `budget alanı yok: ${JSON.stringify(state.understanding.budget)}`,
  );
  assert.equal(state.fields.budget?.provenance, "EXPLICIT_TEXT");
  const bag = toResolverFieldBag(state);
  assert.ok(bag.budget, `bag.budget boş: ${JSON.stringify(bag)}`);
  const kgOnly = syncFromText(null, "Oto koltuğu arıyorum 9-36 kg").state;
  assert.notEqual(kgOnly.fields.budget?.kind, "VALUE", "kg aralığı bütçe sayıldı");
});

check("automotive: 'İzmir Bornova' written without a comma is the location", () => {
  const { state } = syncFromText(
    null,
    "2019 Renault Clio arıyorum, İzmir Bornova, bütçem 700 bin",
  );
  /* 2026-11-30 KALICI KARAR (kurucu): anlama katmanı il ve ilçeyi AYRI
     taşır (f809809). Eskiden `location.city` birleşik "İzmir / Bornova"
     değerini taşıyordu; ölçüt aynı: ikisi de doğru okunur. */
  const city = state.understanding.location?.city?.value;
  const district = state.understanding.location?.district?.value;
  assert.equal(
    `${String(city ?? "")} / ${String(district ?? "")}`,
    "İzmir / Bornova",
    `understanding city=${JSON.stringify(state.understanding.location)}`,
  );
  /* Konum kanonik alan olarak yazılmaz (dokunulmamış ortak alan sunucuya
     sızmamalı kuralı); sayfa onu anlama katmanından okur. Ölçüt sayfa
     yoludur: soru görünmez. */
  const schedule = scheduleFor(
    "2019 Renault Clio arıyorum, İzmir Bornova, bütçem 700 bin",
    { budget: "700000" },
  );
  assert.ok(!schedule.visible.some((q) => q.fieldKey === "city"), schedule.visible.map((q) => q.fieldKey).join(","));
});

check("automotive: owned vehicle with fault language routes to automotive service", () => {
  for (const text of [
    "Aracım çalışmıyor arıza var",
    "Arabam bozuldu, tamir lazım",
    "Otomobilimin bakımı gerekiyor",
  ]) {
    const { state } = syncFromText(null, text);
    assert.equal(state.categoryId, "automotive", `${text} → ${state.categoryId}`);
    assert.equal(String(state.fields.needType?.value ?? ""), "service", `${text} needType`);
  }
  /* Yalın "araç" bu kuralın dışındadır: kiralama ve satın alma dokunulmaz. */
  const rental = syncFromText(null, "Araç kiralamak istiyorum, İstanbul, 3 gün").state;
  assert.notEqual(String(rental.fields.needType?.value ?? ""), "service", "araç kiralama service oldu");
  /* Ev yardımcısı kuralı önce gelir; "aracım" geçmeyen hizmet metni değişmez. */
  const helper = syncFromText(null, "ev yardımcısı arıyorum").state;
  assert.equal(helper.categoryId, "services");
});

/**
 * SORU OLMAK İÇİN PROFİL GEREKİR (kurucu, 2026-09-12). Akış sonuna kadar
 * boşaltılır; hiçbir soru ham form etiketi taşımaz, ürüne yabancı eski
 * alan (sunucuya ekran boyutu, kahve makinesine kurulum) sorulmaz.
 */
function drainSchedule(text: string): { keys: string[]; prompts: string[] } {
  const { state } = syncFromText(null, text);
  const hybrid = resolveHybridQuestions(state);
  /* Sayfa ile aynı bağlam: kanonik alanlar (ürün tipi dâhil) zamanlayıcıya
     gider; harness ürün bağlamını gizleyip profilleri susturmasın. */
  const values: Record<string, string> = {
    ...toResolverFieldBag(state),
    budget: "25000",
    city: "İstanbul / Kadıköy",
  };
  const fieldStates: Record<string, { kind: string; value: string | null; provenance: string | null }> =
    Object.fromEntries(
      Object.entries(state.fields).map(([key, field]) => [
        key,
        {
          kind: field.kind,
          value: field.kind === "VALUE" ? String(field.value ?? "") : null,
          provenance: field.provenance ?? null,
        },
      ]),
    );
  const answered: string[] = [];
  const keys: string[] = [];
  const prompts: string[] = [];
  for (let i = 0; i < 40; i++) {
    const schedule = scheduleComposerQuestions({
      categoryId: state.categoryId ?? "technology",
      needType:
        state.fields.needType?.kind === "VALUE"
          ? String(state.fields.needType.value ?? "")
          : null,
      candidates: hybrid.candidates,
      values,
      fieldStates,
      answeredKeys: answered,
    });
    const next = schedule.visible[0];
    if (!next) break;
    keys.push(next.fieldKey);
    prompts.push(next.prompt);
    /* 2026-11-30: miktar yayın kapısıdır ve geçerli bir miktar ister; "x"
       miktar değildir, kapı onu kabul etmez ve soru her turda yeniden gelir.
       Harness gerçek kullanıcı gibi miktar yazar. */
    const answer = next.fieldKey === "quantity" ? "1 adet" : "x";
    values[next.fieldKey] = answer;
    fieldStates[next.fieldKey] = { kind: "VALUE", value: answer, provenance: "EXPLICIT_BROWSE" };
    answered.push(next.fieldKey);
  }
  return { keys, prompts };
}

check("legacy form fields are not scheduled as questions", () => {
  const cases: Array<{ text: string; forbidden: string[] }> = [
    { text: "Sunucu arıyorum", forbidden: ["screenSize"] },
    { text: "Kahve makinesi arıyorum", forbidden: [] },
    { text: "Yemek takımı arıyorum", forbidden: [] },
    { text: "Köşe koltuk arıyorum", forbidden: [] },
    { text: "Hasta monitörü arıyorum", forbidden: [] },
    { text: "Bebek arabası arıyorum", forbidden: [] },
  ];
  for (const c of cases) {
    const { keys, prompts } = drainSchedule(c.text);
    for (const key of c.forbidden) {
      assert.ok(!keys.includes(key), `${c.text}: ${key} soruldu (${keys.join(",")})`);
    }
    for (const prompt of prompts) {
      assert.ok(
        prompt.trim().endsWith("?"),
        `${c.text}: ham etiket soru oldu → "${prompt}" (${keys.join(",")})`,
      );
    }
  }
});

check("category common fields without a profile still ask with a real sentence", () => {
  const { keys, prompts } = drainSchedule("Elektrikli forklift arıyorum");
  const at = keys.indexOf("quantity");
  assert.ok(at >= 0, `makine adet sorusu düştü: ${keys.join(",")}`);
  /* 2026-11-30 KALICI KARAR: makine ürün köküdür; miktar artık kategorinin
     ortak alanından değil, yayın kapısı olan satın alma miktarı profilinden
     sorulur. Kontrolün amacı aynı kalır: soru gerçek bir cümledir. */
  assert.equal(prompts[at], "Kaç adet ya da ne kadar satın alacaksınız?");
});

check("automotive vehicle: drive type and warranty stay as optional selects", () => {
  const { keys } = drainSchedule("2019 Renault Clio arıyorum");
  assert.ok(keys.includes("driveType"), keys.join(","));
  assert.ok(keys.includes("warranty"), keys.join(","));
  for (const gone of ["generation", "engine", "bodyCondition"]) {
    assert.ok(!keys.includes(gone), `${gone} hâlâ soruluyor: ${keys.join(",")}`);
  }
});

check("consumables are not asked for second-hand or model", () => {
  for (const text of [
    "Bebek için ıslak mendil arıyorum",
    "Bebek gıdası arıyorum",
    "Yemek takımı arıyorum",
    "Ev temizlik malzemeleri arıyorum",
  ]) {
    const { keys } = drainSchedule(text);
    assert.ok(!keys.includes("condition"), `${text}: condition soruldu (${keys.join(",")})`);
    assert.ok(!keys.includes("model"), `${text}: model soruldu (${keys.join(",")})`);
  }
  const durable = drainSchedule("Bebek arabası arıyorum").keys;
  assert.ok(durable.includes("condition"), `bebek arabası: condition düştü (${durable.join(",")})`);
});

check("software project uses its own contract, not hardware questions", () => {
  const { state } = syncFromText(null, "Kurumsal web sitesi yaptırmak istiyorum");
  assert.equal(state.categoryId, "technology");
  assert.equal(
    String(state.fields.needType?.value ?? ""),
    "software",
    `needType=${JSON.stringify(state.fields.needType)}`,
  );
  const { keys, prompts } = drainSchedule("Kurumsal web sitesi yaptırmak istiyorum");
  for (const gone of ["brand", "quantity", "condition", "model", "screenSize", "specs"]) {
    assert.ok(!keys.includes(gone), `${gone} soruldu: ${keys.join(",")}`);
  }
  /* Platform metinden çözüldüyse ("web sitesi" → Web) sorulmaz; çözülmediyse
     sözleşmenin ilk sorusudur. İkisi de kuralın gereğidir. */
  const known = toResolverFieldBag(state).platform;
  assert.ok(
    keys.includes("platform") || Boolean(known),
    `platform ne soruldu ne metinden geldi: ${keys.join(",")}`,
  );
  const schedule = scheduleFor("Kurumsal web sitesi yaptırmak istiyorum");
  const city = schedule.visible.find((q) => q.fieldKey === "city");
  assert.ok(city, `konum sorusu yok: ${schedule.visible.map((q) => q.fieldKey).join(",")}`);
  assert.equal(city.prompt, "Hizmet nerede verilecek?");
  assert.ok(
    city.escapeChoices.some((c) => c.value === "remote"),
    `uzaktan kaçışı yok: ${JSON.stringify(city.escapeChoices)} / ${prompts.join(" | ")}`,
  );
});

check("scheduler: RE without city cannot review", () => {
  const schedule = scheduleFor("Kiralık 3+1 daire arıyorum");
  const readiness = computeComposerPublishReadiness({
    hasUsableText: true,
    schedule,
    categoryId: "real-estate",
    realEstateLocationComplete: false,
  });
  assert.equal(readiness.canReview, false);
  assert.ok(
    schedule.blockingFieldKeys.includes("city") ||
      readiness.blockingLabels.some((l) => /il|konum|ilçe/i.test(l)),
  );
});

check("budget open_to_offers satisfies quote_critical", () => {
  assert.equal(
    isFieldSatisfied({
      fieldKey: "budget",
      state: { softStatus: "open_to_offers", value: "open_to_offers" },
      importance: "quote_critical",
      allowUnknown: true,
      allowDontCare: true,
    }),
    true,
  );
});

check("skip optional does not satisfy publish_required", () => {
  assert.equal(
    isFieldSatisfied({
      fieldKey: "city",
      state: {},
      importance: "publish_required",
      allowUnknown: false,
      allowDontCare: false,
      optionallySkipped: true,
    }),
    false,
  );
});

check("scenario: Arçelik TV facts", () => {
  const { byKey } = factsMap("Arçelik 55 inç televizyon arıyorum");
  assert.match(String(byKey.brand ?? ""), /Arçelik/i);
  assert.ok(!byKey.model || !/inç|televizyon/i.test(byKey.model));
  assert.ok(
    /televizyon|tv/i.test(String(byKey.productType ?? byKey.applianceType ?? "")),
  );
});

check("scenario: A55 D model kept", () => {
  const { byKey } = factsMap("Arçelik A55 D 55 inç televizyon arıyorum");
  assert.match(String(byKey.brand ?? ""), /Arçelik/i);
  assert.match(String(byKey.model ?? ""), /A55\s*D/i);
  assert.ok(!/Galaxy/i.test(String(byKey.model ?? "")));
});

check("scenario: matbaa no brand", () => {
  const { byKey, categoryId } = factsMap(
    "Matbaa için 5000 broşür baskısı istiyorum",
  );
  assert.ok(
    categoryId === "printing" ||
      /matbaa|baskı|print/i.test(categoryId ?? ""),
  );
  assert.ok(!byKey.brand || isInvalidBrandCandidate(byKey.brand));
  assert.ok(!byKey.model);
});

check("scenario: Heidelberg pump", () => {
  const { byKey } = factsMap(
    "Heidelberg SM 74 için nemlendirme pompası arıyorum",
  );
  assert.match(String(byKey.brand ?? ""), /Heidelberg/i);
  assert.match(String(byKey.model ?? ""), /SM\s*74/i);
});

check("scenario: RE with location", () => {
  const { byKey, categoryId, state } = factsMap(
    "Ankara Çankaya’da kiralık 3+1 daire arıyorum",
  );
  assert.equal(categoryId, "real-estate");
  const city =
    byKey.city ?? state.understanding.location?.city?.value ?? "";
  assert.match(String(city), /Ankara/i);
  assert.ok(!byKey.brand, `brand should be empty, got ${byKey.brand}`);
  assert.ok(!byKey.model, `model should be empty, got ${byKey.model}`);
  const schedule = scheduleFor(
    "Ankara Çankaya’da kiralık 3+1 daire arıyorum",
  );
  assert.ok(!schedule.blockingFieldKeys.includes("city"));
});

check("scenario: Clio facts", () => {
  const { byKey } = factsMap("2019 Renault Clio 1.5 dCi otomatik arıyorum");
  assert.match(String(byKey.brand ?? ""), /Renault/i);
  assert.match(String(byKey.model ?? ""), /Clio/i);
});

check("scenario: Bosch Serie 6", () => {
  const { byKey } = factsMap("Bosch Serie 6 çamaşır makinesi arıyorum");
  assert.match(String(byKey.brand ?? ""), /Bosch/i);
  // Serie 6 may be family — model must not be invented garbage
  if (byKey.model) {
    assert.ok(!/çamaşır|makine/i.test(byKey.model));
  }
});

check("focused selectVisible ≤ 3", () => {
  const { state } = syncFromText(
    null,
    "Arçelik 55 inç televizyon arıyorum",
  );
  const hybrid = resolveHybridQuestions(state);
  const focused = selectFocusedQuestions({
    candidates: hybrid.candidates,
    strategy: null,
    requiredDynamicKeys: [],
    dynamicFields: [],
    categoryId: state.categoryId ?? "technology",
    values: {},
    maxVisible: 3,
  });
  assert.ok(focused.length <= 3);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
