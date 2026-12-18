/** The optional Maira screen must use the normal catalogue and answer pipeline.
 * No network requests, database fixtures, model calls or outbound notifications. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { chatCategory, chatRoots, chooseTile, seedChatWalk } from "../src/lib/request-composer/chat-browser";
import { buildTileFollowUp } from "../src/lib/request-composer/v2/tile-follow-up";
import { createBrowseWalkState, type BrowseWalkState } from "../src/lib/request-composer/ui-helpers";
import { begin, nextTurn, normalizedReply, saveReply, toDraft } from "../src/lib/printing/chat";
import { planGeneralHandoff } from "../src/lib/printing/general-handoff";

const roots = chatRoots();
assert.equal(roots.length, 11);
assert.deepEqual(chatRoots(["printing"]).map(r => r.categoryId), ["printing"]);
assert.equal(chatCategory("Emlak", ["printing"]), null);
assert.equal(chatCategory("Bebek arabası almak istiyorum."), null);
assert.equal(chatCategory("Kadıköy’de 3+1 kiralık daire arıyorum."), null);
assert.equal(chatCategory("emlak")?.categoryId, "real-estate");
assert.equal(chatCategory("mobilya")?.categoryId, "furniture");
let paths = 0;
function count(walk: BrowseWalkState) {
  assert(walk.stack.length <= 10);
  const step = buildTileFollowUp(walk);
  if (!step) { paths++; return; }
  for (const option of step.options) {
    const next = chooseTile(walk, option);
    assert(next.stack.length > walk.stack.length, option.label);
    assert.equal(next.categoryId, walk.categoryId);
    count(next);
  }
}
for (const root of roots) {
  if (root.categoryId === "printing") continue; // covered by verify-printing-pilot-v1
  let walk = chooseTile(createBrowseWalkState(), root);
  assert.equal(chatCategory(root.label)?.categoryId, root.categoryId);
  count(walk);
  for (;;) {
    const step = buildTileFollowUp(walk);
    if (!step) break;
    const preferred = ["Konut", "Kiralık", "Daire"];
    const item = step.options.find(node => preferred.includes(node.label)) ?? step.options[0]!;
    walk = chooseTile(walk, item);
  }
  const seed = seedChatWalk(walk);
  assert.equal(seed.state.categoryId, root.categoryId);
  let chat = begin(seed.text, undefined, seed.state);
  assert(!chat.blocked, seed.text);
  for (let i = 0; i < 25; i++) {
    const turn = nextTurn(chat);
    if (!turn) break;
    assert.notEqual(turn.kind, "product", seed.text);
    const value = turn.kind === "location" ? "İstanbul / Şişli" : turn.kind === "budget" ? "32.000 TL" :
      turn.optional ? "Şimdilik geç" : turn.choices[0] || "Standart ölçü";
    const reply = normalizedReply(turn,value);
    assert(reply, turn.key);
    chat = saveReply(chat,turn,reply);
  }
  const draft = toDraft(chat);
  assert(draft && !draft.job, seed.text);
  const review = planGeneralHandoff(draft);
  assert.equal(review?.selection, root.categoryId, seed.text);
  assert.equal(review?.state.categoryId, root.categoryId, seed.text);
  assert.equal(review?.common.city, "İstanbul / Şişli", seed.text);
  if (root.categoryId === "real-estate") {
    assert.match(seed.text,/Kiralık daire/);
    assert.equal(review?.state.fields.listingType?.value, "Kiralık");
    assert.equal(review?.realEstate?.ilce, "Şişli");
  }
}
console.log("Kategori yolları", paths, "· Seçimden önizlemeye geçen ana kategoriler", roots.length - 1);
for (const script of ["verify-general-chat.ts", "verify-general-handoff.ts"]) {
  execFileSync(process.execPath, ["--import", "tsx", join(__dirname,script)], { stdio:"inherit" });
}
