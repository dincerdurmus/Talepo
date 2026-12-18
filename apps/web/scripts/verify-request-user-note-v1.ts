/**
 * KİŞİNİN KENDİ NOTU (kurucu, 2026-12-04).
 *
 * "İnsanlar başka bir açıklama da eklemek isteyebilirler. Onlara o imkânı da
 * vermek lazım." Kartın altında bir not satırı vardır; not yayında açıklamanın
 * sonuna kendi başlığıyla eklenir. Bu doğrulayıcı notun nasıl temizlendiğini,
 * açıklamaya nasıl eklendiğini, iletişim bilgisinin sunucu kuralıyla nottan da
 * çıktığını ve sayfanın notu doğru yerlere bağladığını tutar. Görünüm kaynak
 * dosyadan ölçülür, tarayıcıda ayrıca canlıda bakılır.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-request-user-note-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describeContactInfo, stripContactInfo } from "../src/lib/membership/contact-filter";
import { buildPublishDescriptions } from "../src/lib/request/publish-descriptions";
import { appendUserNote, normalizeUserNote, USER_NOTE_HEADING, USER_NOTE_MAX_LENGTH } from "../src/lib/request/user-note";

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
const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

/* 1 — not temizlenir: boşluk, üst üste boş satır, sınır. */
const long = "a".repeat(USER_NOTE_MAX_LENGTH + 50);
check(
  "the note is trimmed, its blank lines collapse and its length is capped",
  normalizeUserNote("  zemin kat olmasın  ") === "zemin kat olmasın" && normalizeUserNote("bir\r\n\r\n\r\n\r\niki  \nüç") === "bir\n\niki\nüç" &&
    normalizeUserNote(long).length === USER_NOTE_MAX_LENGTH && normalizeUserNote(null) === "" && normalizeUserNote(undefined) === "" && normalizeUserNote("   \n \n ") === "" &&
    normalizeUserNote(`${"a".repeat(USER_NOTE_MAX_LENGTH - 1)} b`) === "a".repeat(USER_NOTE_MAX_LENGTH - 1),
  JSON.stringify([normalizeUserNote("bir\r\n\r\n\r\n\r\niki  \nüç"), normalizeUserNote(long).length]),
);

/* 2 — not açıklamanın sonuna kendi başlığıyla eklenir; boş not hiçbir şey eklemez. */
const description = "Buzdolabı arıyorum.\nNo-frost olsun.";
check(
  "the note goes to the end of the description under its own heading",
  appendUserNote(description, "Fatura şart.") === `${description}\n\n${USER_NOTE_HEADING}\nFatura şart.` && appendUserNote(`${description}\n\n`, " Fatura şart. ") === `${description}\n\n${USER_NOTE_HEADING}\nFatura şart.` &&
    appendUserNote("", "Fatura şart.") === `${USER_NOTE_HEADING}\nFatura şart.` && USER_NOTE_HEADING === "Alıcının notu:",
  appendUserNote(description, "Fatura şart."),
);
check(
  "an empty note leaves the description untouched",
  appendUserNote(description, "") === description && appendUserNote(description, "   \n ") === description && appendUserNote(description, null) === description && appendUserNote(description, undefined) === description,
);

/* 3 — iletişim bilgisi sunucu kuralıyla nottan da çıkar (aynı açıklama, aynı kural). */
const withPhone = appendUserNote(description, "Beni 0532 123 45 67 numaradan arayın, mail: ali@example.com");
const stripped = stripContactInfo(withPhone);
check(
  "contact details written in the note are found and stripped by the server rule",
  describeContactInfo(withPhone).length >= 2 && !/0532|123 45 67|ali@example\.com/u.test(stripped) && stripped.includes(USER_NOTE_HEADING) && stripped.includes("Buzdolabı arıyorum."),
  `${describeContactInfo(withPhone).join(",")} → ${stripped}`,
);
const schema = read("src/server/request/request-schema.ts");
check(
  "the server strips the published and the edited description, whatever the client sends",
  /* 2026-12-05: düzenlenmiş açıklama da algılanır ve temizlenir; tedarikçi sayfası önce onu okur. */
  schema.includes("const publishDescription = stripContacts ? stripContactInfo(description) : description;") &&
    schema.includes("`${title} ${description} ${professionalDescription} ${rawInputExplicit ?? \"\"}`") &&
    schema.includes("stripContacts && professionalDescription ? stripContactInfo(professionalDescription) : professionalDescription"),
);

/* 4 — kart: not satırı, yazı alanı, sınır, yayınlanan kartta yalnız okunur. */
const cardFile = read("src/components/request/talep/RequestCardPanel.tsx");
const noteBlock = cardFile.slice(cardFile.indexOf("function CardNote("), cardFile.indexOf("export function RequestCardPanel("));
check(
  "the card has a note row with an add button, a text area and a save button",
  ['data-testid="talep-card-note"', 'data-testid="talep-card-note-add"', 'data-testid="talep-card-note-input"', 'data-testid="talep-card-note-save"', 'data-testid="talep-card-note-cancel"', 'data-testid="talep-card-note-edit"', 'data-testid="talep-card-note-text"']
    .every((needle) => noteBlock.includes(needle)) &&
    noteBlock.includes("maxLength={USER_NOTE_MAX_LENGTH}") && noteBlock.includes("props.onChange?.(normalizeUserNote(draft));") && noteBlock.includes("Eklemek istediğiniz bir not var mı?"),
);
check(
  "a published card shows the note read-only and an empty note shows nothing",
  noteBlock.includes("const editable = !props.locked && Boolean(props.onChange);") && noteBlock.includes("if (!editable && !saved) return null;") &&
    cardFile.includes("<CardNote note={note} locked={locked} onChange={onNoteChange} />") &&
    cardFile.indexOf("<CardNote note={note}") < cardFile.indexOf('data-testid="talep-card-change"'),
);
check("the note row tells the person that contact details are hidden", noteBlock.includes("Telefon ve e-posta yazmayın, Talepo bunları gizler."));

/* 5 — sayfa: not karta bağlıdır, yayında açıklamaya eklenir, cümleye karışmaz. */
const page = read("src/app/talep/page.tsx");
const posted = buildPublishDescriptions({
  description, professionalText: "No-frost buzdolabı talebi.", replies: [], userNote: "Fatura şart.",
});
check(
  "the page hands the note to the card and appends it to the published description",
  page.includes("note={userNote}") && page.includes("onNoteChange={setUserNote}") &&
    /const descriptions = buildPublishDescriptions\(\{[\s\S]{0,500}\buserNote\b/u.test(page) &&
    /fetch\("\/api\/requests",[\s\S]{0,500}\.\.\.descriptions,/u.test(page) &&
    posted?.description === appendUserNote(description, "Fatura şart.") &&
    posted.professionalDescription === appendUserNote("No-frost buzdolabı talebi.", "Fatura şart."),
);
check(
  "the note never enters the person's own sentence",
  page.includes("const rawInputForPublish = sanitizeRawInput(requestText);") && !/sanitizeRawInput\([^)]*userNote/u.test(page) && !/requestText[^\n]*\+[^\n]*userNote/u.test(page),
);
check(
  "the publish preview shows the note when there is one",
  page.includes('data-testid="publish-preview-note"') && page.includes("{normalizeUserNote(userNote)}") && page.includes("{normalizeUserNote(userNote) ? ("),
);
check(
  "the note survives the sign-up round trip and is cleared when a new request starts",
  /manualValues,\n\s+userNote,\n\s+commonDraft,/u.test(page) && page.includes('setUserNote(typeof draft.userNote === "string" ? normalizeUserNote(draft.userNote) : "");') &&
    (page.match(/setUserNote\(""\);/gu) ?? []).length === 3 &&
    /hybrid\.resetWithText\(example\);\n\s+clearCategoryOverridesOnTextEdit\(\);\n\s+setManualValues\(\{\}\);\n\s+setUserNote\(""\);/u.test(page),
);
check(
  "editing the sentence keeps the note",
  !/const nextText = formatBudgetNumbersInText\(value\);[\s\S]{0,400}?setUserNote\(""\)/u.test(page),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
