/** Offline. All configuration is synthetic and scoped to this test process. */
import assert from "node:assert/strict";
import { evaluateIyzicoBillingReadiness } from "../src/lib/billing/iyzico/config";
import { passwordResetAvailable } from "../src/server/email/email-transport";
import { assertCheckoutAvailable } from "../src/server/billing/get-provider";

const ready = {
  NODE_ENV: "production", TALEPO_PAYMENT_PROVIDER: "iyzico",
  TALEPO_IYZICO_API_KEY: "fixture", TALEPO_IYZICO_SECRET_KEY: "fixture",
  TALEPO_IYZICO_MERCHANT_ID: "fixture", TALEPO_IYZICO_ENVIRONMENT: "production",
  TALEPO_BILLING_CALLBACK_BASE_URL: "https://test.invalid",
  TALEPO_IYZICO_PLAN_PROFESSIONAL_MONTHLY: "test-plan",
} as const;
const check = (change: Record<string, string>) => evaluateIyzicoBillingReadiness({ ...ready, ...change }).reasons;
assert.deepEqual(check({}), ["dynamic_pricing_not_supported"]);
assert.ok(!evaluateIyzicoBillingReadiness(ready).ready);
assert.ok(check({ TALEPO_IYZICO_ENVIRONMENT: "sandbox" }).includes("sandbox_credentials_in_production"));
assert.ok(check({ TALEPO_BILLING_CALLBACK_BASE_URL: "http://test.invalid" }).includes("invalid_callback"));
assert.ok(check({ TALEPO_IYZICO_PLAN_PROFESSIONAL_MONTHLY: "" }).includes("missing_plan_professional"));
assert.ok(check({ TALEPO_IYZICO_BASE_URL: "https://test.invalid" }).includes("invalid_production_endpoint"));
Object.assign(process.env, {
  NODE_ENV: "production", TALEPO_PAYMENT_PROVIDER: "none",
  EMAIL_API_KEY: "fixture", EMAIL_FROM: "admin@test.invalid", EMAIL_PROVIDER: "none",
  NEXTAUTH_SECRET: "x".repeat(32), APP_BASE_URL: "https://test.invalid",
});
assert.throws(assertCheckoutAvailable);
assert.equal(passwordResetAvailable(), false);
for (const provider of ["resend", "brevo"]) {
  process.env.EMAIL_PROVIDER = provider;
  assert.ok(passwordResetAvailable());
}
process.env.APP_BASE_URL = "http://localhost:3000";
assert.equal(passwordResetAvailable(), false);
process.env.APP_BASE_URL = "https://test.invalid";
process.env.EMAIL_FROM = "invalid";
assert.equal(passwordResetAvailable(), false);
console.log("PASS public checkout and password reset availability");
