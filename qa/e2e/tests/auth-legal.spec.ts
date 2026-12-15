import { expect, test, type Page } from "@playwright/test";

test.use({ launchOptions: { executablePath: process.env.TALEPO_CHROMIUM_PATH } });

const documents = [
  { path: "/kullanim-kosullari", title: "Kullanım koşulları", link: /Kullanım koşulları/ },
  { path: "/gizlilik-politikasi", title: "KVKK Aydınlatma Metni", link: /KVKK/ },
];

async function checkWidth(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

for (const path of ["/giris", "/kayit"]) {
  test(`${path} belgeleri yeni sekmede açar, form ve onay durumu korunur`, async ({ page }) => {
    await page.route("**/api/auth/providers-status", route => route.fulfill({ json: { google: true } }));
    await page.goto(path);
    await expect(page.getByRole("button", { name: /Google ile devam et/ })).toBeVisible();
    const email = page.getByRole("textbox", { name: /E-posta/ });
    await email.fill("deneme@example.invalid");
    const terms = page.getByRole("checkbox", { name: /Kullanım koşullarını/ });
    if (path === "/kayit") {
      await expect(page.getByRole("checkbox")).toHaveCount(1);
      await expect(terms).not.toBeChecked();
      await expect(terms).toHaveJSProperty("required", true);
      await terms.check();
      await page.getByText("Firma üyeliği hakkında", { exact: true }).click();
      await expect(page.getByText(/Profesyonel üyelik gerekir/)).toBeVisible();
    }
    await checkWidth(page);
    const footer = page.getByRole("navigation", { name: "Yasal belgeler" });
    for (const doc of documents) {
      const link = footer.getByRole("link", { name: doc.link });
      await expect(link).toHaveAttribute("href", doc.path);
      await expect(link).toHaveAttribute("target", "_blank");
      const [tab] = await Promise.all([page.waitForEvent("popup"), link.click()]);
      try {
        await expect(tab.getByRole("heading", { level: 1, name: doc.title })).toBeVisible();
      } finally {
        await tab.close();
      }
    }
    await expect(email).toHaveValue("deneme@example.invalid");
    if (path === "/kayit") await expect(terms).toBeChecked();
  });

  test(`${path} sosyal giriş kapalıyken de iki belgeye erişilir`, async ({ page }) => {
    await page.route("**/api/auth/providers-status", route => route.fulfill({ json: { google: false } }));
    const providers = page.waitForResponse("**/api/auth/providers-status");
    await page.goto(path);
    await providers;
    await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
    const footer = page.getByRole("navigation", { name: "Yasal belgeler" });
    for (const doc of documents) {
      await expect(footer.getByRole("link", { name: doc.link })).toBeVisible();
    }
  });
}

for (const doc of documents) {
  test(`${doc.title} bölüm bağlantıları ve açma kapama denetimleri`, async ({ page }, testInfo) => {
    await page.goto(doc.path + "#haklar");
    const sections = page.locator("main details[id]");
    const rights = page.locator("details#haklar");
    await expect(sections).toHaveCount(8);
    await expect(rights).toHaveJSProperty("open", true);
    await expect(rights.locator("summary")).toBeInViewport();
    await rights.locator("summary").press("Enter");
    await expect(rights).toHaveJSProperty("open", false);
    await page.getByRole("button", { name: "Tümünü aç" }).click();
    await expect(page.locator("main details[id][open]")).toHaveCount(8);
    await checkWidth(page);
    await page.getByRole("button", { name: "Tümünü kapat" }).click();
    await expect(page.locator("main details[id][open]")).toHaveCount(0);

    const contents = page.getByRole("navigation", { name: "İçindekiler" });
    if (testInfo.project.name === "masaustu") {
      await contents.locator('a[href="#iletisim"]').click();
      await expect(page.locator("details#iletisim")).toHaveJSProperty("open", true);
    } else {
      await expect(contents).toBeHidden();
    }
  });
}
