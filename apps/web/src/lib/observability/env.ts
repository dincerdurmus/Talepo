/**
 * Environment variable classification + production validation helpers.
 * Does not print secret values.
 */

export type EnvClass = "REQUIRED" | "OPTIONAL" | "DEVELOPMENT_ONLY";

export type EnvVarSpec = {
  name: string;
  classification: EnvClass;
  /** Server-only — must not be NEXT_PUBLIC_ */
  serverOnly?: boolean;
  description: string;
};

export const ENV_CATALOG: EnvVarSpec[] = [
  {
    name: "DATABASE_URL",
    classification: "REQUIRED",
    serverOnly: true,
    description: "Prisma/Postgres connection (pooler OK for some reads).",
  },
  {
    name: "DIRECT_URL",
    classification: "REQUIRED",
    serverOnly: true,
    description: "Session-mode URL for migrations and interactive transactions.",
  },
  {
    name: "NEXTAUTH_SECRET",
    classification: "REQUIRED",
    serverOnly: true,
    description: "NextAuth JWT/session secret.",
  },
  {
    name: "NEXTAUTH_URL",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Canonical app URL for auth callbacks.",
  },
  {
    name: "GOOGLE_CLIENT_ID",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Google OAuth client id.",
  },
  {
    name: "GOOGLE_CLIENT_SECRET",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Google OAuth client secret.",
  },
  {
    name: "DATAFORSEO_LOGIN",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Price provider credential.",
  },
  {
    name: "DATAFORSEO_PASSWORD",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Price provider credential.",
  },
  {
    name: "TALEPO_LUNA_ENABLED",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Enable direct OpenAI (Luna) request assistant integration.",
  },
  {
    name: "TALEPO_LUNA_API_KEY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "OpenAI API key for Luna request assistant (falls back to OPENAI_API_KEY).",
  },
  {
    name: "TALEPO_LUNA_MODEL",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "OpenAI model id for request assistant (default: gpt-6-luna).",
  },
  {
    name: "TALEPO_LUNA_REASONING_EFFORT",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Reasoning effort for request assistant (none|low|medium|high).",
  },
  {
    name: "OPENAI_API_KEY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "OpenAI API key (used by image moderation and as fallback for Luna).",
  },
  {
    name: "TALEPO_ANALYSIS_ENABLED",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Legacy alias for TALEPO_LUNA_ENABLED.",
  },
  {
    name: "EMAIL_PROVIDER",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "Outbound email provider id: 'resend' | 'brevo'. Boşsa teslim dürüstçe 'unconfigured' sayılır; sahte başarı üretilmez. ŞİFRE SIFIRLAMA BUNA BAĞLIDIR — boşsa kullanıcı sıfırlama bağlantısını alamaz.",
  },
  {
    /**
     * Üçü BİRLİKTE olmalıdır; yarım yapılandırma sessizce çalışmaz duruma
     * düşmesin diye `resolveEmailTransportConfig` eksik sayar (2026-09-15).
     */
    name: "EMAIL_API_KEY",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "API key for EMAIL_PROVIDER. Required together with EMAIL_PROVIDER and EMAIL_FROM; without all three no email is sent at all.",
  },
  {
    name: "EMAIL_FROM",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "Verified sender address for outbound email (must be verified at the provider, otherwise every send is rejected).",
  },
  {
    name: "EMAIL_FROM_NAME",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Display name on outbound email. Defaults to 'Talepo'.",
  },
  {
    /** 2026-11-28 anahtarı; ayrıntı server/auth/email-verification.ts. */
    name: "REQUIRE_VERIFIED_EMAIL",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "'true' iken e-postası doğrulanmamış (dış girişle gelmeyen) hesap talep yayınlayamaz ve teklif veremez. E-posta sağlayıcısı çalışmadan açılmamalı: kimse doğrulama bağlantısı alamaz.",
  },
  {
    name: "APP_BASE_URL",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "Absolute public origin used to build links inside emails (password reset, notifications). Falls back to NEXTAUTH_URL, then VERCEL_URL, then localhost — a wrong value sends users to the wrong host.",
  },
  {
    name: "ALLOW_MOCK_UPGRADE",
    classification: "DEVELOPMENT_ONLY",
    serverOnly: true,
    description: "Enables mock plan upgrades — must be off in production.",
  },
  {
    name: "ALLOW_MOCK_CREDITS",
    classification: "DEVELOPMENT_ONLY",
    serverOnly: true,
    description: "Enables mock credit grants — must be off in production.",
  },
  {
    name: "ALLOW_MOCK_BILLING",
    classification: "DEVELOPMENT_ONLY",
    serverOnly: true,
    description: "Enables mock billing provider/webhooks — must be off in production.",
  },
  {
    name: "TALEPO_PAYMENT_PROVIDER",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Payment provider id (none|mock|stripe|iyzico|…). No silent vendor pick.",
  },
  {
    name: "TALEPO_IYZICO_API_KEY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico API key (server-only). Alias: IYZICO_API_KEY.",
  },
  {
    name: "TALEPO_IYZICO_SECRET_KEY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico secret key (server-only). Alias: IYZICO_SECRET_KEY.",
  },
  {
    name: "TALEPO_IYZICO_MERCHANT_ID",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico merchant id (MID) — required for subscription webhook V3.",
  },
  {
    name: "TALEPO_IYZICO_ENVIRONMENT",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "sandbox | production — do not infer payment env from NODE_ENV alone.",
  },
  {
    name: "TALEPO_IYZICO_BASE_URL",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Override iyzico API base URL.",
  },
  {
    name: "TALEPO_IYZICO_PLAN_PREMIUM_MONTHLY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico pricingPlanReferenceCode for PREMIUM monthly.",
  },
  {
    name: "TALEPO_IYZICO_PLAN_PROFESSIONAL_MONTHLY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico pricingPlanReferenceCode for PROFESSIONAL monthly.",
  },
  {
    name: "TALEPO_IYZICO_PLAN_CORPORATE_MONTHLY",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "iyzico pricingPlanReferenceCode for CORPORATE monthly.",
  },
  {
    name: "TALEPO_BILLING_CALLBACK_BASE_URL",
    classification: "OPTIONAL",
    serverOnly: true,
    description: "Public HTTPS base for billing callback/webhook URLs.",
  },
  {
    name: "TALEPO_PRODUCT_EVENTS_STDOUT",
    classification: "DEVELOPMENT_ONLY",
    serverOnly: true,
    description: "Print product events to stdout.",
  },
  {
    name: "OFFER_MEDIA_DIR",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "Offer photo directory for fs storage mode. Default .data/offer-media.",
  },
  {
    name: "OFFER_MEDIA_STORAGE",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "fs (local disk) | inline (bytes live in the DB row). Default is inline on serverless (VERCEL / AWS_LAMBDA_FUNCTION_NAME), fs otherwise; set explicitly to override.",
  },
  {
    /**
     * ZAMANLANMIŞ İŞLERİN TEK ANAHTARI — KATALOGDA YOKTU (2026-09-15).
     *
     * `vercel.json` dört cron tanımlar ve dördü de `CRON_SECRET` yoksa 401 ile
     * fail-closed düşer: kategori sağlama, eşleşme backfill'i, acil teklif
     * hatırlatması, şikayet eskalasyonu. Doğru davranış, ama değişken
     * katalogda olmadığı için `/api/ready` yokluğunu HİÇ göstermiyordu:
     * üretimde unutulursa dört iş de sessizce hiç çalışmaz ve hiçbir sağlık
     * kontrolü bunu söylemez. Sessiz durma, bozuk çalışmaktan daha zor
     * fark edilir.
     *
     * OPSİYONEL olarak kaydedilir çünkü yokluğu uygulamayı çökertmez —
     * yalnız zamanlanmış işleri durdurur; hazırlık raporunda görünmesi
     * yeterlidir.
     */
    name: "CRON_SECRET",
    classification: "OPTIONAL",
    serverOnly: true,
    description:
      "Shared secret for the four vercel.json cron routes (category-provisioning, match-backfill, urgent-nudge, overdue-complaints). Missing: every scheduled job fails closed with 401 and never runs.",
  },
];

export type EnvValidationResult = {
  ok: boolean;
  missingRequired: string[];
  developmentOnlyEnabledInProduction: string[];
  clientLeakRisks: string[];
  presentOptional: string[];
};

function isPresent(name: string): boolean {
  const v = process.env[name];
  return typeof v === "string" && v.trim().length > 0;
}

export function validateEnvironment(
  options?: { nodeEnv?: string },
): EnvValidationResult {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const isProd = nodeEnv === "production";

  const missingRequired: string[] = [];
  const developmentOnlyEnabledInProduction: string[] = [];
  const clientLeakRisks: string[] = [];
  const presentOptional: string[] = [];

  // Either DATABASE_URL or DIRECT_URL can satisfy DB at runtime (prisma helper).
  const hasDb = isPresent("DATABASE_URL") || isPresent("DIRECT_URL");
  if (!hasDb) {
    missingRequired.push("DATABASE_URL|DIRECT_URL");
  }
  if (isProd && !isPresent("DIRECT_URL")) {
    missingRequired.push("DIRECT_URL");
  }
  if (!isPresent("NEXTAUTH_SECRET") && isProd) {
    missingRequired.push("NEXTAUTH_SECRET");
  }
  // In non-prod, still recommend but don't hard-fail local tooling without secret
  // Hard gate below uses production-only for NEXTAUTH when assertProduction.

  if (!isPresent("NEXTAUTH_SECRET") && !isProd) {
    // soft — listed only when hardGateNonProdSecrets requested
  }

  for (const spec of ENV_CATALOG) {
    if (spec.serverOnly && spec.name.startsWith("NEXT_PUBLIC_")) {
      clientLeakRisks.push(spec.name);
    }
    if (spec.classification === "OPTIONAL" && isPresent(spec.name)) {
      presentOptional.push(spec.name);
    }
    if (
      isProd &&
      spec.classification === "DEVELOPMENT_ONLY" &&
      isPresent(spec.name) &&
      process.env[spec.name] === "true"
    ) {
      developmentOnlyEnabledInProduction.push(spec.name);
    }
  }

  for (const key of Object.keys(process.env)) {
    if (
      key.startsWith("NEXT_PUBLIC_") &&
      /(SECRET|PASSWORD|PRIVATE|TOKEN|API_KEY)/i.test(key)
    ) {
      clientLeakRisks.push(key);
    }
  }

  const ok =
    missingRequired.length === 0 &&
    clientLeakRisks.length === 0 &&
    (!isProd || developmentOnlyEnabledInProduction.length === 0);

  return {
    ok,
    missingRequired: [...new Set(missingRequired)],
    developmentOnlyEnabledInProduction: [
      ...new Set(developmentOnlyEnabledInProduction),
    ],
    clientLeakRisks: [...new Set(clientLeakRisks)],
    presentOptional,
  };
}

/**
 * Production hard gate — call from instrumentation / deploy:check.
 * Never logs secret values.
 */
export function assertProductionEnvironmentHardGate(options?: {
  nodeEnv?: string;
  /** When true, exit process on failure (server boot). */
  exitProcess?: boolean;
}): EnvValidationResult {
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const result = validateEnvironment({ nodeEnv });

  if (nodeEnv !== "production") {
    return result;
  }

  // Always require NEXTAUTH_SECRET in production hard gate
  if (!isPresent("NEXTAUTH_SECRET")) {
    if (!result.missingRequired.includes("NEXTAUTH_SECRET")) {
      result.missingRequired.push("NEXTAUTH_SECRET");
    }
    result.ok = false;
  }

  if (
    result.missingRequired.length > 0 ||
    result.developmentOnlyEnabledInProduction.length > 0 ||
    result.clientLeakRisks.length > 0
  ) {
    result.ok = false;
    const lines = [
      "[talepo:env] PRODUCTION ENVIRONMENT HARD GATE FAILED",
      result.missingRequired.length
        ? `missing_required=${result.missingRequired.join(",")}`
        : null,
      result.developmentOnlyEnabledInProduction.length
        ? `dev_only_enabled=${result.developmentOnlyEnabledInProduction.join(",")}`
        : null,
      result.clientLeakRisks.length
        ? `client_leak_risks=${result.clientLeakRisks.join(",")}`
        : null,
    ].filter(Boolean);

    console.error(lines.join(" | "));

    if (options?.exitProcess) {
      process.exit(1);
    }
    throw new Error("Production environment hard gate failed");
  }

  return result;
}

/** Safe summary for readiness — never includes values. */
export function envValidationPublicSummary(result: EnvValidationResult) {
  return {
    ok: result.ok,
    missingRequiredCount: result.missingRequired.length,
    developmentOnlyRiskCount: result.developmentOnlyEnabledInProduction.length,
    clientLeakRiskCount: result.clientLeakRisks.length,
  };
}
