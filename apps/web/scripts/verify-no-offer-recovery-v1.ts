import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buyerRecoveryTips, recoveryStage, withinBuyerArea } from "../src/lib/request/no-offer-recovery";

const start = new Date("2026-01-01T00:00:00.000Z");
const at = (hours: number, offset = 0) => new Date(start.getTime() + hours * 3_600_000 + offset);
for (const [boundary, prior] of [[1, 0], [6, 1], [12, 6], [24, 12], [48, 24]]) {
  assert.equal(recoveryStage(start, at(boundary, -1)), prior);
  assert.equal(recoveryStage(start, at(boundary)), boundary);
}
assert.equal(recoveryStage(null, start), 0);
assert.equal(recoveryStage(start, at(-1)), 0);
assert.equal(recoveryStage(start, at(500)), 48);

const area = (city: string | null, district: string | null = null) => ({ city, district });
const request = area("İstanbul / Kadıköy, Üsküdar");
assert.equal(withinBuyerArea(request, area("İstanbul", "Üsküdar")), true);
assert.equal(withinBuyerArea(request, area("İSTANBUL / KADIKÖY")), true);
assert.equal(withinBuyerArea(request, area("İstanbul")), false);
assert.equal(withinBuyerArea(request, area("İstanbul", "Maltepe")), false);
assert.equal(withinBuyerArea(request, area("İstanbul / Şişli", "Kadıköy")), false);
assert.equal(withinBuyerArea(request, area("Bursa", "Kadıköy")), false);
assert.equal(withinBuyerArea(area("İstanbul", "Kadıköy"), area("İstanbul")), false);
assert.equal(withinBuyerArea(area("Van"), area("Tatvan")), false);
assert.equal(withinBuyerArea(area("İstanbul / Tümü"), area("İstanbul", "Şişli")), true);
assert.equal(withinBuyerArea(area(null), area("Ankara")), true);

assert.deepEqual(buyerRecoveryTips({ MIN_QUANTITY: 1, BUDGET: 1 }), []);
const tips = buyerRecoveryTips({ BUDGET: 2, LOCATION: 1, MISSING_INFO: 5 });
assert.equal(tips.length, 2);
assert.match(tips[0], /Ölçü/);
assert.match(tips[1], /Bütçenizin/);
const actions = readFileSync("src/app/admin/requests/[id]/RequestRecovery.tsx", "utf8");
assert.match(actions, /requirePlatformAdmin\("moderation.manage"\)/);
for (const file of ["no-offer-recovery", "no-offer-actions", "no-offer-followup"]) {
  const source = readFileSync("src/server/request/" + file + ".ts", "utf8");
  assert.doesNotMatch(source, /distributeRequestToCompanies|deliverMatchEmails|createNotification\(|server\/email/);
}
console.log("PASS no-offer recovery steps, area constraints, grouped feedback and in-app-only delivery");
