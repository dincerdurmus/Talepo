import { NextResponse } from "next/server";

import {
  envValidationPublicSummary,
  validateEnvironment,
} from "@/lib/observability/env";
import { evaluateProviderHealth } from "@/lib/observability/provider-health";
import { marketplaceHealth } from "@/server/notifications/marketplace-scheduler";
import { expiryReminderHealth } from "@/server/notifications/expiry-scheduler";

/**
 * Readiness — critical dependencies only.
 * External price providers are optional and never force DOWN alone.
 */
export async function GET() {
  const env = validateEnvironment();
  const checks: Record<
    string,
    { critical: boolean; ok: boolean; detail?: string }
  > = {
    env: {
      critical: true,
      ok: env.missingRequired.length === 0,
      detail:
        env.missingRequired.length > 0
          ? `missing:${env.missingRequired.length}`
          : "ok",
    },
  };

  let dbOk = false;
  try {
    const { prisma } = await import("@/lib/prisma");
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  checks.database = {
    critical: true,
    ok: dbOk,
    detail: dbOk ? "ok" : "unreachable",
  };

  const isProd = process.env.NODE_ENV === "production";
  checks.dev_only_flags = {
    critical: isProd,
    ok: !isProd || env.developmentOnlyEnabledInProduction.length === 0,
    detail:
      env.developmentOnlyEnabledInProduction.length > 0
        ? `enabled:${env.developmentOnlyEnabledInProduction.length}`
        : "ok",
  };

  // Optional — informational only (in-memory telemetry window)
  let providerSamples: { provider: string; durationMs: number; success: boolean; errorCode?: string }[] =
    [];
  try {
    const { getProviderTelemetry } = await import(
      "@/server/price-intelligence/provider-telemetry"
    );
    providerSamples = getProviderTelemetry(50);
  } catch {
    providerSamples = [];
  }
  const provider = evaluateProviderHealth("dataforseo", providerSamples);
  checks.price_provider = {
    critical: false,
    ok: provider.state !== "UNAVAILABLE",
    detail: provider.state,
  };

  // Billing / iyzico — optional for core app readiness; degraded when misconfigured.
  let billingDetail = "provider_none";
  let billingOk = true;
  try {
    const { getBillingProviderStatus } = await import(
      "@/server/billing/get-provider"
    );
    const { getIyzicoProviderHealth } = await import(
      "@/lib/billing/iyzico/client"
    );
    const billing = getBillingProviderStatus();
    const iyzicoHealth = getIyzicoProviderHealth();
    if (billing.providerId === "iyzico") {
      billingOk = billing.billingReady && iyzicoHealth.state !== "UNAVAILABLE";
      billingDetail = billing.billingReady
        ? `iyzico:${iyzicoHealth.state}`
        : `iyzico_not_ready:${billing.readinessReasons.join(",")}`;
    } else {
      billingDetail = billing.status;
      billingOk = true; // core app remains ready without paid billing
    }
  } catch {
    billingDetail = "billing_status_unavailable";
    billingOk = true;
  }
  checks.billing_provider = {
    critical: false,
    ok: billingOk,
    detail: billingDetail,
  };

  /*
   * E-posta taşıyıcısı (2026-12-06): yalnız sağlayıcı adı ve doğrulama
   * zorunluluğunun açık olup olmadığı; anahtar ya da gönderen adresi yazılmaz.
   * Kapalıysa şifre sıfırlama ve doğrulama e-postaları gitmez.
   */
  try {
    const { resolveEmailTransportConfig } = await import("@/server/email/email-transport");
    const { isVerifiedEmailRequired } = await import("@/server/auth/email-verification");
    const transport = resolveEmailTransportConfig();
    checks.email_provider = {
      critical: false,
      ok: Boolean(transport),
      detail: `${transport ? transport.provider : "NONE"}${isVerifiedEmailRequired() ? ";verify_required" : ""}`,
    };
  } catch {
    checks.email_provider = { critical: false, ok: false, detail: "email_status_unavailable" };
  }

  checks.expiry_reminders = { critical: false, ...expiryReminderHealth() };
  for (const job of ["stock_release", "no_offer_followup", "reorder_reminders"] as const) {
    checks[job] = { critical: false, ...marketplaceHealth(job) };
  }
  const criticalFailed = Object.values(checks).some((c) => c.critical && !c.ok);
  const status = criticalFailed ? "not_ready" : "ready";

  return NextResponse.json(
    {
      ok: !criticalFailed,
      status,
      timestamp: new Date().toISOString(),
      env: envValidationPublicSummary(env),
      checks,
    },
    { status: criticalFailed ? 503 : 200 },
  );
}
