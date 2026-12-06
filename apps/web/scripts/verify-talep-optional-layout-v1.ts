/**
 * TALEP SAYFASI, İSTEĞE BAĞLI SORULAR VE YAYIN DÜĞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu: "Sorular altta açılıyor ama silik duruyor, talebi yayınla yukarıda
 * kalıyor ve soruları doldurmadan talebin yayınlanabileceği bilgisi çok zor
 * görünüyor. O satırlar (adım izi) çok silik kalıyor." Kararları: A düzeni
 * (önce soru, yayın altta), vazgeçme düğmeleri ikiye iner, markalar doğrudan
 * kutucuk olarak görünür, Maira başlığı ve adım izi kalır.
 *
 * Model ve veritabanı çağrılmaz. Görünüm kaynak dosyadan, çıkışlar gerçek
 * zamanlayıcı çıktısından ölçülür.
 * Run: npx tsx scripts/verify-talep-optional-layout-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { OPTIONAL_DETAILS_NOTE, PUBLISH_WITHOUT_ANSWERS_NOTE } from "../src/lib/request/contact-notice";
import { scheduledToFocusedQuestion } from "../src/lib/request-composer/v2/focused-questions";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";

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

/*
  TABANLAR HEDEF DEĞİLDİR. 2026-12-03 ölçümü: 11 kökte 42 geçilebilen soru,
  34'ünde "Fark etmez", 22 yayını kilitleyen soru. Tabanlar ölçümden sonra,
  onun altına kondu; yalnız döngünün boşalmasını (sorular ölçülmeden yeşil
  çıkmasını) yakalar.
*/
const SKIPPABLE_FLOOR = 30;
const DONT_CARE_FLOOR = 20;
const BLOCKING_FLOOR = 15;

console.log("\n=== TALEP OPTIONAL LAYOUT V1 ===\n");

/* 1. Çıkışlar: geçilebilen soruda genel "bilmiyorum" yoktur. */
const filled = { budget: "20000 TL", city: "Ankara", district: "Çankaya", quantity: "1 adet" };
const skippable = new Set<string>();
const blocking = new Set<string>();
const tripleExit: string[] = [];
const lostSkip: string[] = [];
const blockingLostUnknown: string[] = [];
const dontCareKept = new Set<string>();
for (const categoryId of ["furniture", "real-estate", "automotive", "appliances", "technology", "services", "health", "baby", "home-kitchen", "machinery", "printing"]) {
  for (const values of [{}, filled]) {
    const skipped: string[] = [];
    for (let guard = 0; guard < 40; guard += 1) {
      const plan = scheduleNextQuestions({ categoryId, hybridCandidates: [], values, optionalSkippedKeys: skipped, realEstateLocationComplete: values === filled });
      if (plan.visible.length === 0) break;
      for (const question of plan.visible) {
        const focused = scheduledToFocusedQuestion(question);
        const soft = focused.control?.softOptions ?? [];
        const id = `${categoryId}/${question.fieldKey}`;
        const schedulerSkips = (question.escapeChoices ?? []).some((e) => e.value === "skip_optional");
        const schedulerUnknown = (question.escapeChoices ?? []).some((e) => e.value === "unknown");
        if (schedulerSkips) {
          skippable.add(id);
          if (!soft.some((o) => o.value === "skip")) lostSkip.push(id);
          if (question.fieldKey !== "dimensions" && (soft.some((o) => o.value === "unknown") || focused.escapeChoices?.some((e) => e.value === "unknown") || focused.quickChoices?.some((c) => c.value === "unknown"))) tripleExit.push(id);
          if (question.allowDontCare && soft.some((o) => o.value === "no_preference")) dontCareKept.add(id);
        } else {
          blocking.add(id);
          if (schedulerUnknown && !soft.some((o) => o.value === "unknown") && !focused.escapeChoices?.some((e) => e.value === "unknown")) blockingLostUnknown.push(id);
        }
        if (!skipped.includes(question.fieldKey)) skipped.push(question.fieldKey);
      }
    }
  }
}
/* Sayılar hedef değildir: 2026-12-03 ölçümünün tabanıdır ve döngünün boş dönmesini yakalar. */
check(`no skippable question shows the generic "don't know" exit (${skippable.size} questions measured)`, skippable.size >= SKIPPABLE_FLOOR && tripleExit.length === 0, [...new Set(tripleExit)].slice(0, 8).join(" ; "));
check(`every skippable question keeps its skip exit, and "no preference" stays where the question allows it (${dontCareKept.size})`, lostSkip.length === 0 && dontCareKept.size >= DONT_CARE_FLOOR, [...new Set(lostSkip)].slice(0, 6).join(" ; "));
check(`a question that blocks publishing keeps "don't know" where the scheduler gives it (${blocking.size} questions measured)`, blocking.size >= BLOCKING_FLOOR && blockingLostUnknown.length === 0, [...new Set(blockingLostUnknown)].join(" ; "));
const focusedSource = read("src/lib/request-composer/v2/focused-questions.ts");
check("the measurement question keeps its own exits", focusedSource.includes('const dropsGenericUnknown = Boolean(skipEscape) && q.fieldKey !== "dimensions";'));

/* 2. Yayın düğmesi: telefonda altta sabit, masaüstünde kartın altında; bilgisi yanında. */
const page = read("src/app/talep/page.tsx");
const dock = page.indexOf('data-testid="composer-publish-dock"');
const dockBlock = page.slice(dock, page.indexOf("Sabit butonun altında kalan içerik için pay", dock));
const details = page.indexOf('data-testid="composer-optional-details"');
const detailsBlock = page.slice(details, page.indexOf('data-testid="composer-optional-summary"', details));
const cardAt = page.indexOf("<RequestCardPanel");
const deskAt = page.indexOf('data-testid="composer-publish-desktop"');
const deskBlock = page.slice(deskAt, deskAt + 1900);
check(
  "on desktop the publish button sits under the request card and the one in the question column is hidden",
  deskAt > cardAt && deskAt < page.indexOf('data-testid="talep-step-closed-notice"') &&
    deskBlock.includes("hidden gap-2 lg:sticky lg:bottom-0 lg:z-10 lg:grid") && deskBlock.includes("handlePublishAttempt();") &&
    deskBlock.includes('data-testid="composer-review-cta-desktop"') && page.includes("{publishReadyOnCard ? (") &&
    dockBlock.includes('? "lg:hidden"') && dockBlock.includes(": `lg:hidden max-lg:fixed"),
);
check(
  "the desktop button opens on the same gate as the phone button",
  page.includes('readingPhase === "quote" && !hybrid.isSyncing && composerReadiness.canReview && !composerReadiness.outOfScopeNotice;') &&
    page.includes("{hybrid.isSyncing || !composerReadiness.canReview ? null : ("),
);
check(
  "on the phone the button is still fixed to the bottom and hidden while the keyboard is open",
  dockBlock.includes("max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0") && dockBlock.includes('keyboardOpen ? "max-lg:hidden" : ""'),
);
check(
  "both publish buttons say the questions are not required, only when there are optional questions",
  PUBLISH_WITHOUT_ANSWERS_NOTE === "Sorular zorunlu değil. İstediğiniz an yayınlayabilirsiniz." &&
    /\{hasOptionalQuestions \? \(\s*<p\s*data-testid="composer-publish-optional-note"[\s\S]{0,220}\{PUBLISH_WITHOUT_ANSWERS_NOTE\}/u.test(dockBlock) &&
    /\{hasOptionalQuestions \? \(\s*<p data-testid="composer-publish-optional-note-desktop"[\s\S]{0,160}\{PUBLISH_WITHOUT_ANSWERS_NOTE\}/u.test(deskBlock) &&
    page.includes("const hasOptionalQuestions = requestCard.extras.length > 0 || Boolean(questionPanel);") &&
    /* 2026-12-06: pay sayfanın gerçek sonuna, ikincil alana taşındı (telefonda kart sorunun altına indi). */
    /hasOptionalQuestions\s*\?\s*"max-lg:pb-\[114px\]"\s*:\s*"max-lg:pb-\[86px\]"/.test(page),
);
check(
  "the box says first that the request is ready and can be published, then that answering is not required",
  OPTIONAL_DETAILS_NOTE.startsWith("Talebiniz yayına hazır, isterseniz hemen yayınlayabilirsiniz.") && OPTIONAL_DETAILS_NOTE.endsWith("Cevaplamak zorunda değilsiniz.") &&
    OPTIONAL_DETAILS_NOTE.length < 160 && page.includes("{OPTIONAL_DETAILS_NOTE}") &&
    /* "Zorunlu değil" ekranda bir kez yazar: sorunun kendi rozetinde (kutunun başlığında ikinci bir rozet yok). */
    !page.includes("composer-optional-pill"),
  String(OPTIONAL_DETAILS_NOTE.length),
);

/* 3. Kutunun içi: önce soru, sonra sıradaki sorular; silik değil. */
const question = page.indexOf('data-testid="composer-optional-question"');
const extras = page.indexOf('data-testid="talep-card-extras"');
check(
  "inside the box the open question comes first and the next questions follow under their own label",
  question > details && extras > question && page.slice(extras, extras + 700).includes("Sıradaki sorular"),
);
check(
  "the box and its buttons are drawn at full strength, not as pale dashed outlines",
  detailsBlock.includes('"rounded-[22px] border border-[#0b1917]/[0.10] bg-white shadow-') && !page.includes("border-dashed border-[#0f766e]/30") &&
    page.includes('"border-[#0f766e]/45 bg-white text-[#0f5f59] hover:bg-[#f0fdfa]"') &&
    page.includes('className="m-0 text-[15px] leading-[1.5] text-[#0f1f1d]"'),
);

/* 4. Marka sorusu: kutucuklar doğrudan, tek ana düğme, altında çıkışlar. */
const panel = read("src/components/request/v2/FocusedQuestionsPanel.tsx");
const brandAt = panel.indexOf("function BrandMultiControl");
const brand = panel.slice(brandAt, panel.indexOf("{customOpen ? (", brandAt));
check(
  "a short brand list is shown directly as boxes, a long one keeps the open and close button",
  panel.includes("const BRAND_DIRECT_LIMIT = 12;") && brand.includes("const direct = brands.length > 0 && brands.length <= BRAND_DIRECT_LIMIT;") &&
    brand.indexOf("{direct ? (") > 0 && brand.indexOf('data-testid="brand-multi-toggle"') > brand.indexOf("{direct ? (") &&
    brand.includes('<input type="checkbox" checked={on} onChange={() => toggle(opt.value)} className="sr-only" />'),
);
check(
  "the brand question has one primary button and its exits sit under it as text buttons",
  brand.indexOf('data-testid="brand-multi-save"') < brand.indexOf('data-testid="brand-multi-exits"') &&
    brand.includes("min-h-[50px] w-full rounded-[14px] bg-[#0f1f1d]") && !brand.includes(">veya<") &&
    /data-testid="brand-multi-exits"[\s\S]{0,260}props\.control\.softOptions\s*\.filter\(\(o\) => o\.soft\)[\s\S]{0,260}props\.onAnswer\(opt\.value\)/u.test(brand),
);
check(
  "an optional question is labelled as not required and the health note no longer competes with it",
  /data-testid="composer-question-optional"[\s\S]{0,260}Zorunlu değil/u.test(panel) &&
    /data-testid="composer-health-note"\s*className="m-0 flex items-start gap-2 text-\[12\.5px\]/u.test(panel) && !panel.includes("bg-amber-50/80 px-3 py-2 text-xs"),
);

/* 5. Adımlar okunur kutucuklardır; Maira başlığı, cümle ve iz yerinde. */
const trail = read("src/components/request/talep/StepTrail.tsx");
check(
  "the step trail is drawn as ticked boxes at reading size and strength",
  trail.includes('className="relative m-0 flex list-none flex-wrap items-start gap-2 p-0"') &&
    trail.includes("inline-flex min-h-10 max-w-full items-center rounded-xl border bg-white pl-2.5 pr-3.5 text-left text-[14px]") &&
    trail.includes('"font-medium text-[#0f1f1d]/85"') && !trail.includes("text-[#0f1f1d]/55") && !trail.includes("text-left text-[12.5px]") &&
    trail.includes('<Check className="h-3 w-3 text-white" strokeWidth={3} />'),
);
check(
  "an opened step still unfolds in place at full width, and the sentence row keeps its edit label",
  trail.includes('className={`relative max-w-full ${open ? "basis-full" : ""}`}') && trail.includes('data-testid="talep-trail-open"') &&
    trail.includes('data-testid="talep-trail-sentence-edit"') && page.includes("<StepTrail") && page.includes("<MairaStatusLine") && page.includes("<ReadingSentence"),
);

/* 6. İlk kez gelen kişi: yol çizgisi ve talebi değiştirme. */
const journey = read("src/components/request/talep/JourneySteps.tsx");
check(
  "the journey line shows written, check and publish, with the middle step current",
  journey.includes('const STEPS = ["Yazdınız", "Kontrol edin", "Yayınlayın"] as const;') && journey.includes('aria-current={current ? "step" : undefined}') &&
    page.includes('{readingPhase === "quote" ? <JourneySteps /> : null}') && page.indexOf("<JourneySteps />") < page.indexOf("<MairaStatusLine"),
);
const card = read("src/components/request/talep/RequestCardPanel.tsx");
check(
  "the card offers to change the request through the existing sentence edit path, and not after publishing",
  card.includes("{!locked && onChangeRequest ? (") && card.includes("Aradığınız bu değil mi?") &&
    /data-testid="talep-card-change-request"\s*onClick=\{onChangeRequest\}/u.test(card) && card.includes("Talebi değiştir") &&
    page.includes("onChangeRequest={editSentence}") && /function editSentence\(\) \{\s*setTrailOpenKey\(null\);\s*setIntroDecided\(false\);/u.test(page),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
