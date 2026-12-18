import assert from "node:assert/strict";
import { splitEditorialRequestDescription } from "@/lib/panel/editorial-request-description";
import { buildPublishDescriptions, rebuildDescriptionsWithReplies } from "@/lib/request/publish-descriptions";
import { splitUserNote, USER_NOTE_HEADING } from "@/lib/request/user-note";
import { parseCreateRequestInput } from "@/server/request/request-schema";

const rawInput = "Matbaam için kurumsal bir web sitesi yaptırmak istiyorum.";
const instruction = "Teklifte işin kapsamını, toplam ücreti ve teslim süresini belirtin.";
const professionalText = rawInput + "\n\n" + instruction;
const choice = { question: "Sitede hangi özellikler olsun?", answer: "Teklif formu", skipped: false };
const replies = [
  choice, choice,
  { question: "Hangi renk?", answer: "Bu konuyu geç.", skipped: true },
  { question: "Başka istek?", answer: "Ürün kataloğu\nmail@example.org", skipped: false },
];

for (const publishVersion of ["manual", "ai"] as const) {
  for (const userNote of ["", "Fatura şart."]) {
    const descriptions = buildPublishDescriptions({
      professionalText, description: publishVersion === "manual" ? rawInput : professionalText, replies, userNote,
    });
    assert.ok(descriptions);
    const stored = parseCreateRequestInput({
      ...descriptions, title: "Kurumsal web sitesi", rawInput, publishVersion,
      category: { slug: "services", name: "Hizmetler" },
      city: "Uzaktan", budget: "25000", fields: [],
    });
    assert.equal(stored.rawInput, rawInput);
    assert.ok(stored.professionalDescription);
    for (const body of [stored.description, stored.professionalDescription]) {
      assert.equal(body.split(choice.answer).length, 2);
      assert.equal(body.split(USER_NOTE_HEADING).length, userNote ? 2 : 1);
      assert.equal(splitUserNote(body).note, userNote);
      assert.doesNotMatch(body, /Hangi renk|Bu konuyu geç|mail@example/u);
      assert.match(body, /Ürün kataloğu/u);
    }
    const rendered = splitEditorialRequestDescription(stored.professionalDescription, [{ label: "Konum", value: "Uzaktan" }]);
    assert.ok(rendered.textCriteria.includes(choice.question + " " + choice.answer));
    if (!userNote) assert.equal(rendered.expectations, instruction);
    const edit = rebuildDescriptionsWithReplies("Yeni başlık.", splitUserNote(stored.description).body);
    assert.equal(edit.professionalDescription.split(choice.answer).length, 2);
    assert.deepEqual(rebuildDescriptionsWithReplies("Yeni başlık.", edit.description), edit);
    assert.equal(rebuildDescriptionsWithReplies(edit.description, edit.description).description, edit.description);
  }
}

const base = { description: rawInput, professionalText, userNote: "" };
assert.deepEqual(buildPublishDescriptions({ ...base, replies: [replies[2]] }),
  { description: rawInput, professionalDescription: professionalText });
const long = buildPublishDescriptions({ ...base, professionalText: "a".repeat(6_000), replies });
assert.ok(long && long.professionalDescription.includes(choice.answer));
assert.doesNotMatch(long.professionalDescription, /mail@example/u);
assert.equal(buildPublishDescriptions({ ...base, professionalText: "a".repeat(10_000), replies }), null);
assert.equal(buildPublishDescriptions({ ...base, description: "a".repeat(10_000), replies }), null);
const oldBody = rawInput + "\n\nVerdiğim ek bilgiler:\nHangi özellik?\nTeklif formu mail@example.org";
const oldEdited = rebuildDescriptionsWithReplies(professionalText, oldBody);
assert.match(oldEdited.professionalDescription, /Teklif formu/u);
assert.doesNotMatch(oldEdited.professionalDescription, /mail@example/u);
console.log("PASS manual and AI publish, supplier and edit visibility, contact removal, skips, deduplication and limits");
