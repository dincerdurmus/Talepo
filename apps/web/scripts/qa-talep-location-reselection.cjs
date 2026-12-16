// Playwright fixture: supply a fresh, authenticated local buyer page with baseURL,
// in a development DB with the printing category. Run with touch and mouse.
// The fixture owns browser setup. This test stops before publishing.
const assert = require("node:assert/strict");

const requestText = "10.000 adet 20x15x5 cm tek renk baskılı kraft kutu istiyorum. Bütçem 100.000 TL.";
const compact = (s) => s.trim().replace(/\s+/gu, " ");

async function checkLocation(page, { mobile, initial = "", snapshot = async () => {} }) {
  const test = (id) => page.getByTestId(id);
  const field = page.locator("#composer-il-filter");
  const district = page.locator("#composer-ilce");
  const picker = test("control-location-picker");
  const card = page.locator("[data-row-key=city]:visible");
  const trail = page.locator("[data-trail-key=city]:visible");
  const cover = test("talep-cover-preview");
  const province = (name) => picker.getByRole("checkbox", { name, exact: true });
  const all = picker.getByRole("checkbox", { name: /Türkiye geneli/ });
  const saves = [];
  const press = async (element) => {
    await element.waitFor({ state: "visible" });
    await element.evaluate((e) => e.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" }));
    if (mobile) await element.tap();
    else await element.click();
  };
  const open = async (element) => {
    await press(element);
    await picker.waitFor();
    await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid="control-location-picker"]');
      const rect = e?.getBoundingClientRect();
      return rect && rect.top < innerHeight - 88 && rect.bottom > 100;
    });
    assert.equal(await page.locator("#talep-composer").isVisible(), false);
  };
  const selected = async (name, ilce) => {
    await test("location-il-change").filter({ hasText: name }).waitFor();
    assert.equal(await district.inputValue(), ilce, "district after opening " + name);
    assert.equal(await field.isVisible(), false);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  };
  const save = async (value, stamp) => {
    await press(test("location-save"));
    await picker.waitFor({ state: "hidden" });
    for (const loc of [card, trail]) {
      await loc.filter({ hasText: value }).waitFor();
      assert.equal(compact(await loc.innerText()), "Konum " + value);
    }
    if (stamp) {
      await cover.filter({ hasText: stamp }).waitFor();
      assert.match(await cover.innerText(), /\d+\.\d+°K\s+\d+\.\d+°D/);
    }
    saves.push(value);
    console.log("PASS", mobile ? "touch" : "mouse", value, "card, trail", stamp || "");
  };
  const replace = async (from, to) => {
    await press(test("location-il-change"));
    assert.equal(await field.inputValue(), "", "stale search on reopen");
    assert(await province(from).isChecked());
    await field.fill(to.toLocaleLowerCase("tr-TR"));
    await press(province(to));
    await selected(to, "__all__");
  };
  const blocked = [];
  await page.route(/\/api\/requests\/?(?:\?.*)?$/, (route) => {
    if (route.request().method() === "GET") return route.fallback();
    blocked.push(route.request().method());
    return route.abort();
  });
  assert.equal((await page.goto("/talep", { waitUntil: "load" })).status(), 200);
  await page.waitForTimeout(800);
  await page.locator("#talep-composer").fill(initial || requestText);
  await page.waitForTimeout(820); // Debounced recognition precedes the first step.
  await press(test("composer-intro-continue"));
  if (initial) {
    await card.filter({ hasText: "İstanbul /" }).waitFor();
    await open(card);
    return { picker, save, selected, replace, district };
  }
  await field.fill("istanbul");
  await press(province("İstanbul"));
  await district.selectOption("Kadıköy");
  await save("İstanbul / Kadıköy", "KADIKÖY");
  const previous = await cover.innerText();
  await open(trail);
  await selected("İstanbul", "Kadıköy");
  await snapshot("kadikoy");
  await district.selectOption("Üsküdar");
  await save("İstanbul / Üsküdar", "ÜSKÜDAR");
  await open(card);
  await selected("İstanbul", "Üsküdar");
  await replace("İstanbul", "Ankara");
  assert.equal(await district.locator('option[value="Kadıköy"]').count(), 0);
  await district.selectOption("Çankaya");
  await snapshot("ankara");
  await save("Ankara / Çankaya", "ÇANKAYA");
  assert.notEqual((await cover.innerText()).match(/\d+\.\d+°K/)[0], previous.match(/\d+\.\d+°K/)[0]);
  await press(test("composer-review-cta" + (mobile ? "" : "-desktop")));
  const dialog = page.locator('[role="dialog"]:visible');
  await dialog.waitFor();
  const text = compact(await dialog.innerText());
  assert.match(text, /Ankara.*Çankaya/iu);
  assert.match(text, /100\.000/);
  await snapshot("review");
  await press(test("publish-preview-back"));
  await dialog.waitFor({ state: "hidden" });
  await open(trail);
  await selected("Ankara", "Çankaya");
  await replace("Ankara", "İzmir");
  await save("İzmir");
  await open(card);
  await selected("İzmir", "__all__");
  await district.selectOption("Karşıyaka");
  await save("İzmir / Karşıyaka", "KARŞIYAKA");
  await open(trail);
  await selected("İzmir", "Karşıyaka");
  await press(test("location-il-add"));
  await field.fill("bursa");
  await press(province("Bursa"));
  assert.equal(await district.count(), 0);
  await save("İzmir, Bursa");
  await open(card);
  assert(await province("İzmir").isChecked());
  assert(await province("Bursa").isChecked());
  await press(all);
  await save("Türkiye geneli");
  await open(trail);
  assert(await all.isChecked());
  await press(all);
  await district.selectOption({ value: "İstanbul / Kadıköy" });
  await selected("İstanbul", "Kadıköy");
  await save("İstanbul / Kadıköy", "KADIKÖY");
  await open(card);
  await selected("İstanbul", "Kadıköy");
  assert.deepEqual(blocked, []);
  assert.equal(saves.length, 8);
}
module.exports = { checkLocation, requestText };
