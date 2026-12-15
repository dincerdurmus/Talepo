/**
 * Next.js server boot hook — production env hard gate before traffic.
 * Secret values are never logged.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    return;
  }

  const { assertProductionEnvironmentHardGate } = await import(
    "@/lib/observability/env"
  );
  assertProductionEnvironmentHardGate({ exitProcess: true });

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startExpiryReminders } = await import("@/server/notifications/expiry-scheduler");
    startExpiryReminders(async now => {
      const { createRequestExpiryNotifications } = await import("@/server/notifications/expiry-notices");
      return createRequestExpiryNotifications(now);
    });
    const { startMarketplaceJobs } = await import("@/server/notifications/marketplace-scheduler");
    startMarketplaceJobs({
      async stock(after) {
        const { deliverStockPage } = await import("@/server/monetization/stock-signals");
        return deliverStockPage(after);
      },
      async followup(now) {
        const { runNoOfferFollowup } = await import("@/server/request/no-offer-followup");
        return runNoOfferFollowup(now);
      },
      async reorder(now) {
        const { deliverReorderReminders } = await import("@/server/request/reorder-reminders");
        return deliverReorderReminders(now);
      },
    });
  }
}
