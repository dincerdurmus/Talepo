import assert from "node:assert/strict";
import { FULL_MONTH_REQUESTS, mairaMargin } from "../src/lib/maira/margin";

const base = { rate: "51,3053", revenue: "427,54", fee: "15", overhead: "80", requestUsd: "0,014", reserve: true };
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8);
const example = mairaMargin(base);
assert.equal(FULL_MONTH_REQUESTS, 100);
assert.ok(example?.result);
assert.equal(example.gross, 513.05);
close(example.monthlyUsd, 1.4);
close(example.api, 71.82742);
close(example.budget, 89.784275);
close(example.result.maximum, 118.77);
close(example.result.perRequest, 1.1877);
close(example.result.profit, 242.755725);
close(example.result.margin, 242.755725 / 427.54);
close(example.result.headroom, 28.985725);
assert.equal(example.result.fits, true);

// An exact 50% margin passes. One extra kuruş of costs must fail.
const threshold = { ...base, revenue: "400", rate: "50", fee: "0", overhead: "112.50" };
const boundary = mairaMargin(threshold);
assert.equal(boundary?.result?.margin, 0.5);
assert.equal(boundary.result.fits, true);
assert.equal(mairaMargin({ ...threshold, overhead: "112,51" })?.result?.fits, false);
const loss = mairaMargin({ ...threshold, overhead: "420" });
assert.equal(loss?.result?.maximum, 0);
assert.equal(loss.result.fits, false);
assert.ok(loss.result.margin < 0);
assert.equal(mairaMargin({ ...threshold, reserve: false })?.budget, 70);
assert.equal(mairaMargin({ ...threshold, requestUsd: "0.015" })?.result?.fits, false);
assert.equal(mairaMargin({ ...threshold, overhead: "0" })?.result?.maximum, 200);
for (const field of ["revenue", "fee", "overhead"]) {
  for (const value of ["", " ", "-1", "1,001", "Infinity", "1.000,00"]) {
    assert.equal(mairaMargin({ ...base, [field]: value })?.result, null);
  }
}
assert.equal(mairaMargin({ ...base, revenue: "0" })?.result, null);
assert.equal(mairaMargin({ ...base, revenue: "513.06" })?.aboveGross, true);
for (const value of ["", "1e3", "0", "0,00001", "100000", "1,00001"]) {
  assert.equal(mairaMargin({ ...base, rate: value }), null);
}
assert.equal(mairaMargin({ ...base, requestUsd: "" }), null);
console.log("PASS Maira margin, 18 credits, input boundaries, unknown expenses, reserve and losses");
