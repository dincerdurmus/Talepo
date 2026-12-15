// Run with node --require tsx/cjs scripts/verify-admin-performance-ui-v1.ts
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OfferPerformancePanel, type PerformanceData } from "../src/components/admin/OfferPerformancePanel";
import { displayHealthValue, offerDuration } from "../src/lib/admin-health-presentation";

assert.equal(displayHealthValue({ published: 0, offerCoverage: 0 }, "offerCoverage"), "—");
assert.equal(displayHealthValue({ offers: 0, acceptanceRate: 0 }, "acceptanceRate"), "—");
assert.equal(displayHealthValue({ published: 10, offerCoverage: 0 }, "offerCoverage"), "%0");
assert.equal(displayHealthValue({ offers: 8, acceptanceRate: 12.5 }, "acceptanceRate"), "%12,5");
assert.equal(displayHealthValue({ billingDrift: -1 }, "billingDrift"), "Ölçülemedi");
assert.equal(offerDuration(null), "—");
assert.equal(offerDuration(0.5), "1 dk altı");
assert.equal(offerDuration(60), "1 sa");
assert.equal(offerDuration(125), "2 sa 5 dk");
assert.equal(offerDuration(1_510), "1 gün 1 sa");

const data: PerformanceData = {
  metrics: { published: 10, offerCoverage: 20, offers: 8, acceptanceRate: 12.5, noOffer: 1, zeroReach: 2 },
  periodDays: 30, lastUpdatedAt: "2026-12-15T03:00:00.000Z", canAccessQueue: true,
  performance: {
    covered: 2, medianFirstOfferMinutes: 125, threeSellers: 1, confirmedDeals: 1, buyers: 6, repeatBuyers: 2,
    byCategory: [{ label: "Ambalaj", published: 10, covered: 2, offers: 8, medianFirstOfferMinutes: 125 }],
    byCity: [],
  },
};
function render(canAccessQueue: boolean) {
  return renderToStaticMarkup(createElement(OfferPerformancePanel, {
    data: { ...data, canAccessQueue }, queue: "noOffer", onQueueChange() {},
  }));
}
const admin = render(true);
assert.match(admin, /id="teklif-performansi"/);
assert.match(admin, /2 sa 5 dk/);
assert.match(admin, /%12,5/);
assert.match(admin, /%33,3/);
assert.match(admin, /2 \/ 6 alıcı/);
assert.match(admin, /Karşılıklı tamamlanan işler/);
assert.match(admin, /Pilot hedefleri/);
assert.match(admin, /2 \/ 10 talep teklif aldı/);
assert.match(admin, /id="performans-talepleri"/);
assert.match(admin, /Talepler yükleniyor/);
const restricted = render(false);
assert.doesNotMatch(restricted, /id="performans-talepleri"|Talepler yükleniyor/);
assert.match(restricted, /görüntüleme yetkisi gerekiyor/);
assert.match(restricted, /Ambalaj/);
console.log("Admin performance display and queue permissions passed.");
