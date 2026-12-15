import assert from "node:assert/strict";
import { composeProfessionalDescription, composeRequestTitle, resolveSuggestedRequestTitle } from "../src/lib/ai/request-text-composer";
import { buildDiscoveryProjectionFromState } from "../src/lib/discovery/build-projection";
import { applyPublishAnswersToState, createTextOnlyState } from "../src/lib/request-composer";
import { editProductAnswerLines, restoredProductAnswers } from "../src/lib/request-composer/v2/edit-product-answers";
import { titleSubjectFromFields } from "../src/lib/request-composer/v2/request-card-model";
import { keepLoginPhoto, takeLoginPhoto } from "../src/lib/request/login-photo";
import { REQUEST_MEDIA_MAX_BYTES } from "../src/lib/request/request-media";

function serviceBrief(rawText: string) {
  const state = createTextOnlyState(rawText);
  assert.equal(state.categoryId, "services");
  const { attributes } = buildDiscoveryProjectionFromState(state);
  assert.equal(attributes.condition, undefined);
  const args = { categoryId: "services", rawText, attributes, city: attributes.city };
  const title = resolveSuggestedRequestTitle({
    ...args, composedText: state.lastComposedText, autoTitle: composeRequestTitle(args),
    resolvedPlace: attributes.city, subject: titleSubjectFromFields(state.fields), yearValues: {},
  });
  return { title, description: composeProfessionalDescription({ ...args, commonDraft: { title } }) };
}

async function run() {
  const logo = serviceBrief("İstanbul Fatih’te yeni açacağım kahve dükkânına logo tasarımı yaptırmak istiyorum. 3 taslak ve 2 revizyon olsun. Bütçem 15.000 TL.");
  assert.equal(logo.title, "Yeni açacağım kahve dükkânına logo tasarımı, Fatih");
  assert.match(logo.description, /logo tasarımı yaptırmak istiyorum\./u);
  assert.match(logo.description, /Kapsam: 3 taslak ve 2 revizyon/u);
  assert.doesNotMatch(logo.description, /olsu\b|Sıfır|garanti/u);
  assert.doesNotMatch(serviceBrief("Yeni açılacak ofise temizlik hizmeti istiyorum").description, /Sıfır/u);
  assert.equal(createTextOnlyState("Sıfır iPhone 15 arıyorum").fields.condition.value, "Sıfır");

  const text = "İstanbul Zeytinburnu'nda 10.000 adet 20x15x5 cm tek renk baskılı kraft kutu istiyorum";
  const state = createTextOnlyState(text);
  const projection = buildDiscoveryProjectionFromState(state);
  const answers = restoredProductAnswers(projection, "printing");
  assert.equal(answers.boxPrintCoverage?.value, "Tek renk");
  assert.equal(answers.city, undefined);
  assert.deepEqual(restoredProductAnswers(projection, "services"), {});
  assert.deepEqual(restoredProductAnswers({ ...projection, fieldAuthority: {} }, "printing"), {});
  const edited = applyPublishAnswersToState(state, { ...answers, budget: { mode: "VALUE", value: "100000" } });
  const lines = editProductAnswerLines("printing", edited.fields, ["dimensions", "material"]);
  assert.ok(lines.some((line) => line.label === "Baskı" && line.value === "Tek renk"));
  assert.equal(lines.some((line) => line.key === "material"), false);

  const store = new Map<string, string>();
  const session = {
    getItem: (key: string) => store.get(key) ?? null,
    removeItem: (key: string) => store.delete(key),
    setItem: (key: string, value: string) => store.set(key, value),
  };
  const file = new File([new Uint8Array([0, 127, 255, 42])], "private-name.png", { type: "image/png" });
  const ticket = await keepLoginPhoto(file, true, session, 100);
  assert.doesNotMatch([...store.values()].join(""), /private-name/);
  const photo = takeLoginPhoto(session, ticket, 99);
  assert.equal(photo?.cover, true);
  assert.equal(photo.file.type, file.type);
  assert.deepEqual(await photo.file.arrayBuffer(), await file.arrayBuffer());
  assert.equal(takeLoginPhoto(session, ticket, 99), null);
  assert.equal(takeLoginPhoto(session, await keepLoginPhoto(file, false, session, 99), 99), null);
  await keepLoginPhoto(file, true, session, 100);
  assert.equal(takeLoginPhoto(session, "wrong-ticket", 10), null);
  assert.equal(store.size, 0);
  await assert.rejects(keepLoginPhoto(new File(["bad"], "bad", { type: "text/html" }), true, session, 100));
  await assert.rejects(keepLoginPhoto(new File([new Uint8Array(REQUEST_MEDIA_MAX_BYTES + 1)], "large", { type: "image/png" }), false, session, 100));
  console.log("PASS service title, scope, category condition, edit product answers, one-time same-tab photo and cover");
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
