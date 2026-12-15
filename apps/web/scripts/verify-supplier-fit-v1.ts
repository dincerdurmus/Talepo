import assert from "node:assert/strict";
import { scoreCompanyRequestMatch } from "../src/lib/monetization/company-fit";
import {
  explicitQuantity, explicitUnitCount, parseCompanyMatchPreference, preferenceConflict,
} from "../src/lib/monetization/company-match-preference";
import { DECLINE_REASONS, isDeclineReason } from "../src/lib/request/decline-reasons";

const category = { name: "Matbaa", slug: "matbaa" };
const firm = {
  id: "firm", city: "İstanbul", district: "Kadıköy", description: "Matbaa, ofset ve dijital",
  categories: [{ categoryId: "print", category }],
};
const field = (key: string, textValue: string | null) => ({ field: { key, label: key }, textValue });
const request = {
  id: "request", title: "Matbaa", description: "Ofset", categoryId: "print", category,
  city: "İstanbul / Üsküdar, Kadıköy", district: null,
  fieldValues: [field("printType", "4 renk ofset"), field("quantity", "1.000 adet")],
};
const prefs = { minUnits: 1000, cities: ["İstanbul"], specialties: ["Ofset"], paused: false };
const score = scoreCompanyRequestMatch;
assert.equal(score({ ...firm, categories: [] }, request, prefs).score, 0);
assert.equal(score(firm, { ...request, city: null }).score, 40, "No evidence from the request matching itself");
assert.equal(score(firm, { ...request, city: "Ankara", district: "Kadıköy" }).score, 40);
assert.equal(score(firm, { ...request, city: "İstanbul / Tümü" }).score, 65);
assert.equal(score(firm, request).score, 80);
const complete = score(firm, request, prefs);
assert.equal(complete.score, 100);
assert.equal(complete.reasons.length, 5);
assert.equal(complete.reasons.reduce((total, reason) => total + Number(reason.match(/\+(\d+)/)?.[1]), 0), complete.score);
assert.equal(score({ ...firm, city: "Bursa" }, request, prefs).score, 85, "Declared service area without district");
assert.equal(score(firm, request, { ...prefs, minUnits: 1001 }).score, 0);
assert.equal(score(firm, request, { ...prefs, paused: true }).score, 0);
assert.equal(score(firm, request, { ...prefs, cities: ["Bursa"] }).score, 0);
assert.equal(score(firm, { ...request, city: "Uzaktan" }, prefs).score, 60);
for (const fv of [field("title", "Ofset"), field("printType", "Ofsetsiz"), field("printType", "Ofset değil"),
  field("material", "Ofset hariç"), field("summary", "Ofset"), field("phone", "Ofset"), field("printType", null)]) {
  assert.equal(score(firm, { ...request, fieldValues: [fv] }, prefs).score, 80);
}
for (const qty of [null, "1", "1-2 adet", "50 kg", "10 set", "1,5 adet", "0 adet", "100 adet x 2"]) {
  assert.equal(explicitUnitCount(qty), null);
  assert.equal(preferenceConflict(prefs, null, qty), null);
}
assert.equal(explicitUnitCount("1.000.000 adet"), 1_000_000);
assert.equal(explicitUnitCount("30 TANE"), 30);
assert.equal(explicitQuantity([field("quantity", "10"), field("unit", "adet")]), "10 adet");
assert.equal(explicitQuantity([{ ...field("quantity", null), numberValue: 10 }, field("quantityUnit", "Tane")]), "10 adet");
assert.equal(explicitQuantity([field("quantity", "10 adet"), field("quantityUnit", "kg")]), null);
assert.equal(explicitQuantity([field("quantity", "10"), field("unit", "kg")]), null);
assert.equal(explicitQuantity([field("quantity", "10"), field("quantity", "20"), field("unit", "adet")]), null);
assert.deepEqual(parseCompanyMatchPreference({ ...prefs, cities: ["İstanbul", "İstanbul"] }), prefs);
for (const invalid of [null, [], {}, { minUnits: 0 }, { minUnits: 1.5 }, { minUnits: 1_000_000_001 },
  { cities: ["Kadıköy"] }, { paused: "yes" }, { specialties: ["A"] }, { specialties: ["a@b.c"] },
  { specialties: ["Ara 0555 123 45 67"] }, { specialties: Array(9).fill("Ofset") }, { extra: true }]) {
  const row = invalid && Object.keys(invalid).length ? { ...prefs, ...invalid } : invalid;
  assert.equal(parseCompanyMatchPreference(row), null);
}
for (const reason of Object.keys(DECLINE_REASONS)) assert.equal(isDeclineReason(reason), true);
for (const reason of ["constructor", "__proto__", "Other", "free text", false, null]) assert.equal(isDeclineReason(reason), false);
console.log("PASS — Evidence-based supplier fit, location, unit, specialty and decline validation");
