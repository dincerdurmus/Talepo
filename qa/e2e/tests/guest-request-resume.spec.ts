import { test, expect } from "@playwright/test";

for (const flow of ["kayit", "giris", "geri"] as const) {
  test("Misafir talep önizlemesine döner: " + flow, async ({ page, baseURL }) => {
    if (!baseURL || !["localhost", "127.0.0.1"].includes(new URL(baseURL).hostname)) throw Error("Local only");
    let signedIn = false;
    let publishes = 0;
    let assistantStatus = 401;
    await page.route("**/api/**", async route => {
      const path = new URL(route.request().url()).pathname;
      const json = (data: unknown, status = 200) => route.fulfill({ json: data, status });
      if (path === "/api/categories/active") return json({ categories: [{ slug: "hizmet", name: "Hizmet", description: null }] });
      if (path === "/api/request-assistant") return signedIn
        ? json({ ok: true, enabled: false, conversation: null })
        : json({ ok: false, message: assistantStatus === 401 ? "Devam etmek için giriş yapmalısın." : "Hizmet hatası" }, assistantStatus);
      if (path === "/api/auth/session") return json(signedIn ? { user: { id: "mock", name: "Test" }, expires: "2099-01-01" } : {});
      if (path === "/api/auth/providers") return json({ credentials: { id: "credentials", type: "credentials", name: "Test" } });
      if (path === "/api/auth/csrf") return json({ csrfToken: "mock" });
      if (path === "/api/auth/register") return json({ ok: true });
      if (path === "/api/auth/callback/credentials") {
        signedIn = true;
        const target = new URLSearchParams(route.request().postData() ?? "").get("callbackUrl");
        expect(target).toBe("/talep");
        return json({ url: new URL("/talep", baseURL).href });
      }
      if (path === "/api/requests" && route.request().method() === "POST") publishes++;
      return json({ ok: true, items: [] });
    });
    await page.goto("/talep");
    await page.locator("textarea").first().fill("Logo tasarımı yaptıracağım");
    await page.getByTestId("composer-intro-continue").click();
    await page.getByText("Teklifleri görmek istiyorum", { exact: true }).first().click();
    await page.getByText("İstanbul", { exact: true }).first().click();
    await page.getByText("Kaydet", { exact: true }).first().click();
    await expect(page.getByText("Yayına hazır", { exact: true }).first()).toBeVisible();
    const join = page.getByRole("button", { name: "Üye ol ve devam et" });
    await expect(join).toHaveCount(0);
    await expect(page.getByText(/Kaydı yenile|Devam etmek için giriş/)).toHaveCount(0);
    await page.locator('[data-testid^="composer-review-cta"]:visible').first().click();
    const dialog = page.getByRole("dialog");
    const preview = dialog.getByTestId("publish-preview");
    await expect(dialog).toContainText("Talebinizi binlerce gerçek kişiye göstermek için üye olun ve kaldığınız yerden devam edin.");
    await expect(preview).toContainText("İstanbul");
    const before = await preview.innerText();
    await dialog.getByRole("checkbox").check();
    await join.click();
    await expect(page).toHaveURL(/\/kayit\?callbackUrl=%2Ftalep$/);
    if (flow === "geri") {
      assistantStatus = 503;
      await page.goBack();
    } else {
      if (flow === "giris") await page.locator('a[href^="/giris?callbackUrl"]').first().click();
      else {
        await page.locator('[name="name"]').fill("Test Misafir");
        await page.locator('[name="phone"]').fill("05550000000");
        await page.locator('[name="confirmPassword"]').fill("MockOnly42!");
        await page.locator('[name="terms"]').check();
      }
      await expect(page).toHaveURL(new RegExp("/" + flow + "\\?callbackUrl="));
      await page.locator('[name="email"]').fill("guest@example.invalid");
      await page.locator('[name="password"]').fill("MockOnly42!");
      await page.locator('form button[type="submit"]').first().click();
    }
    await expect(page).toHaveURL(/\/talep$/);
    await expect(preview).toHaveText(before, { useInnerText: true });
    await expect(dialog.getByRole("checkbox")).toBeChecked();
    if (flow === "geri") {
      await expect(join).toBeVisible();
      await page.getByTestId("publish-preview-back").click();
      await expect(page.getByText("Kaydı yenile / tekrar dene")).toBeVisible();
    } else {
      expect(signedIn).toBe(true);
      await expect(join).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: /Yayınla|Evet/ }).first()).toBeVisible();
    }
    expect(publishes).toBe(0);
  });
}
