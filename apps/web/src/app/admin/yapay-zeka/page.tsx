import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { MairaDashboard } from "@/components/admin/MairaDashboard";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { readMairaActivity } from "@/server/admin/maira-activity";
import { readMairaSettings } from "@/server/admin/maira-settings";
import { readOpenAiProjectCosts } from "@/server/admin/openai-costs";
import { readAiCostSummary } from "@/server/ai/usage-log";
import { getProfessionalQuote } from "@/server/billing/professional-quote";
import { engineConfigFromSettings } from "@/server/request-understanding/engine/server";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";
import "./maira.css";

export const dynamic = "force-dynamic";

export default async function AdminAiCostPage() {
  let admin;
  try {
    admin = await requirePlatformAdmin("analytics.view");
  } catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) notFound();

  const isOwner = admin.platformRole === "SUPER_ADMIN";
  const canBill = hasAdminPermission(admin.platformRole, "billing.view");
  const now = new Date();
  // Never serialize a provider config or a settings row into the browser.
  const [summary, activity, settings, quote, project] = await Promise.all([
    (async () => { try { return await readAiCostSummary(); } catch { return null; } })(),
    readMairaActivity(now).catch(() => null),
    isOwner ? readMairaSettings() : null,
    getProfessionalQuote(),
    isOwner ? readOpenAiProjectCosts(now) : null,
  ]);
  const config = settings && engineConfigFromSettings(settings);

  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="Maira ve API bütçesi">
      <MairaDashboard
        summary={summary}
        activity={activity && { ...activity, packs: canBill ? activity.packs : [] }}
        date={now.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" })}
        quote={quote && { rate: quote.rate, date: quote.date }}
        connection={settings && config && project ? {
          budget: settings.budgetUsd, vault: settings.vaultReady, storage: settings.storageReady,
          locked: settings.locked, panel: !!settings.apiKey, configured: config.apiKey.length >= 10,
          model: config.model || "", enabled: config.enabled, project,
        } : null}
      />
    </AdminShell>
  );
}
