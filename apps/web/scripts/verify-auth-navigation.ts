/** Run with node --import tsx scripts/verify-auth-navigation.ts. No DB or HTTP requests. */
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  authPageHref,
  authReturnPath,
  PANEL_PATH_HEADER,
  panelReturnPath,
} from "../src/lib/auth/return-path";

const origin = "https://talepo.invalid";
Object.assign(globalThis, { AsyncLocalStorage });

test("panel proxy forwards the actual internal path only to the request", async () => {
  const { NextRequest } = await import("next/server");
  const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
  const { config, proxy } = await import("../src/proxy");
  for (const url of ["/panel", "/panel/profil", "/panel/taleplerim/t-1/duzenle"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), true);
  }
  for (const url of ["/", "/admin", "/giris", "/api/auth/session", "/panel-extra"]) {
    assert.equal(unstable_doesMiddlewareMatch({ config, url }), false);
  }
  const request = new NextRequest(origin + "/panel/profil?sekme=giris&token=private", {
    headers: { [PANEL_PATH_HEADER]: "/panel/plan" },
  });
  const response = proxy(request);
  assert.equal(response.headers.get("x-middleware-request-" + PANEL_PATH_HEADER), "/panel/profil?sekme=giris");
  assert.equal(response.headers.get(PANEL_PATH_HEADER), null);
  assert.equal(response.headers.get("location"), null);
  assert.match(readFileSync("src/app/panel/layout.tsx", "utf8"), /panelReturnPath\(\(await headers\(\)\).get\(PANEL_PATH_HEADER\)\)/);
});

test("secondary auth pages preserve navigation without publishing private search text", () => {
  for (const path of ["/talep", "/panel/plan", "/panel/mesajlar/a_1", "/panel/profil?sekme=giris", "/panel/teklifler?liste=aktif&sayfa=2"]) {
    for (const auth of ["/kayit", "/giris", "/sifremi-unuttum"] as const) {
      const callback = new URL(authPageHref(auth, path), origin).searchParams.get("callbackUrl");
      assert.equal(callback, path);
      assert.equal(authReturnPath(origin + callback, origin), path);
    }
  }
  assert.equal(panelReturnPath("/panel/talepler?tab=matched&q=private&email=private&category=ev&_rsc=private"), "/panel/talepler?tab=matched&category=ev");
  assert.equal(panelReturnPath("/panel/plan/odeme?token=private"), "/panel/plan");
  assert.equal(panelReturnPath("/panel/teklifler?gonderildi=1&sayfa=2"), "/panel/teklifler?sayfa=2");
  assert.equal(panelReturnPath("/panel/profil?sekme=giris&sekme=hesap"), "/panel/profil?sekme=giris");
});

test("empty, non-panel, external and malformed paths fall back to the panel", () => {
  for (const path of [null, "", "//outside.invalid", "/\\outside.invalid", "/panel//other", "/panel/../giris", "/panel/%2F%2F", "https://outside.invalid/panel", "javascript:void(0)"]) {
    assert.equal(panelReturnPath(path), "/panel");
    assert.equal(authReturnPath(path), "/panel");
  }
  assert.equal(authReturnPath("https://outside.invalid/panel/profil", origin), "/panel");
});

test("legacy routes retain supported filters and reject unrelated parameters", async () => {
  const { default: requests } = await import("../src/app/talepler/page");
  const { default: mine } = await import("../src/app/taleplerim/page");
  const { default: profile } = await import("../src/app/profil/page");
  const { default: messages } = await import("../src/app/mesajlar/page");
  const redirected = (target: string) => (error: unknown) =>
    error instanceof Error && "digest" in error && error.digest === `NEXT_REDIRECT;replace;${target};307;`;
  await assert.rejects(requests({ searchParams: Promise.resolve({ q: "a & b", token: "private" }) }), redirected("/panel/talepler?q=a+%26+b"));
  await assert.rejects(mine({ searchParams: Promise.resolve({ durum: "aktif" }) }), redirected("/panel/taleplerim?durum=aktif"));
  await assert.rejects(profile({ searchParams: Promise.resolve({ sekme: "giris" }) }), redirected("/panel/profil?sekme=giris"));
  assert.throws(messages, redirected("/panel/mesajlar"));
});
