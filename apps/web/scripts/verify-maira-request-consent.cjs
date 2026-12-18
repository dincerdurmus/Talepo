// Run with node scripts/verify-maira-request-consent.cjs. No network or DB.
const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

let balance;
const load = createLoader({
  "@/components/panel/useMairaBalance": { useMairaBalance: () => ({ balance }) },
  "@/lib/request-composer/ui-helpers": { fieldDisplayLabel: key => key },
});
const { RequestAssistantStatus } = load("src/components/request/RequestAssistantStatus.tsx");
const base = {
  current: null, busy: false, error: "", canStart: true, questionsManagedByApp: false,
  onStart: assert.fail, onRetry: assert.fail, onShowQuestion: assert.fail,
};
const render = props => renderToStaticMarkup(createElement(RequestAssistantStatus, { ...base, ...props }));
assert.doesNotMatch(render(), /<button/);
balance = { trials: { request: 1 }, remaining: 400 };
assert.match(render(), /Ücretsiz dene/);
assert.doesNotMatch(render(), /kredi kullan/);
balance = { trials: { request: 0 }, remaining: 17 };
assert.doesNotMatch(render(), /<button/);
balance.remaining = 18;
assert.match(render(), /Talebimi değerlendir · 18 kredi kullan/);
assert.match(render(), /18 kredi düşer.*yayımlamasan da iade edilmez/);
assert.doesNotMatch(render({ questionsManagedByApp: true }), /kredi kullan/);
assert.doesNotMatch(render({ busy: true }), /kredi kullan/);
const failure = { status: "error", turns: [], replies: [] };
assert.match(render({ current: failure }), /Tekrar dene · 18 kredi kullan/);
const followup = { ...failure, replies: [{ question: "Renk?", answer: "Mavi" }] };
assert.doesNotMatch(render({ current: followup }), /kredi kullan/);
console.log("PASS trial, balance, 18-credit consent, retries and included follow-ups");
