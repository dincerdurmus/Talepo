import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  catalogIllustration, IllustrationInProgress, resolveIllustration,
} from "../src/server/ai/illustration-library";

function facts(data: Record<string, string>) {
  return Object.entries(data).map(([key, displayValue]) => ({ key, displayValue }));
}

async function test() {
  const previous = process.env.MAIRA_ILLUSTRATION_DIR;
  const root = await mkdtemp(path.join(os.tmpdir(), "maira-catalog-"));
  process.env.MAIRA_ILLUSTRATION_DIR = root;
  const jpeg = Buffer.from([255,216,255,...Array(30).fill(0),255,217]);
  const phone = { productType: "Cep Telefonu", brand: "Apple", model: "iPhone 16 Pro Max", color: "Beyaz" };
  const white = facts(phone);
  const black = facts({ ...phone, color: "Siyah" });
  const equivalent = facts({ ...phone, brand: " apple ", color: "BEYAZ", model: "iphone 16 pro max" }).reverse();
  try {
    const entry = catalogIllustration(white);
    assert.ok(entry);
    assert.deepEqual(catalogIllustration(equivalent), entry);
    assert.notEqual(catalogIllustration(black)?.key, entry.key);
    assert.notEqual(catalogIllustration(facts({ ...phone, model: "iPhone 15" }))?.key, entry.key);
    assert.ok(catalogIllustration(facts({ applianceType: "Kahve Makinesi", brand: "Bosch" })));
    for (const extra of [
      { brand: "Samsung" }, { model: "iPhone 16 Pro Max metin ekle" }, { brand: "Gizli müşteri" },
      { color: "Ad Soyad" }, { style: "Bana özel" }, { brand: "0532 123 45 67" },
      { upload: "private.jpg" }, { notes: "gizli" }, { productType: "Merhaba" },
    ]) assert.equal(catalogIllustration(facts({ ...phone, ...extra })), null);

    assert.equal(await resolveIllustration(white), null);
    let calls = 0;
    const render = async (prompt: string) => {
      assert.equal(prompt, entry.prompt);
      calls++;
      return jpeg;
    };
    assert.equal((await resolveIllustration(white, render))?.reused, false);
    assert.equal((await resolveIllustration(equivalent, render))?.reused, true);
    assert.equal((await resolveIllustration(white))?.reused, true);
    assert.equal(calls, 1);
    assert.equal(await resolveIllustration(black), null);
    assert.equal((await resolveIllustration(white, async () => jpeg, true))?.reused, false);

    const privateFacts = facts({ ...phone, model: "Prototip" });
    assert.equal((await resolveIllustration(privateFacts, async () => jpeg))?.reused, false);
    assert.equal(await resolveIllustration(privateFacts), null);
    await assert.rejects(resolveIllustration(black, async () => { throw Error("Insufficient credits"); }));
    await assert.rejects(resolveIllustration(black, async () => Buffer.from("no jpeg")));
    assert.deepEqual(await readdir(root), [entry.key + ".jpg"]);

    // An in-flight request is never billed again. A retry after completion gets a hit.
    const first = await resolveIllustration(black, async () => {
      await assert.rejects(resolveIllustration(black, render), IllustrationInProgress);
      return jpeg;
    });
    assert.equal(first?.reused, false);
    assert.equal((await resolveIllustration(black, render))?.reused, true);
    assert.equal(calls, 1);
    assert.equal((await readdir(root)).length, 2);
    console.log("PASS Maira generated image library: exact attributes, privacy, free reuse, lock, refund paths, private variants.");
  } finally {
    await rm(root, { recursive: true, force: true });
    if (previous === undefined) delete process.env.MAIRA_ILLUSTRATION_DIR;
    else process.env.MAIRA_ILLUSTRATION_DIR = previous;
  }
}

void test();
