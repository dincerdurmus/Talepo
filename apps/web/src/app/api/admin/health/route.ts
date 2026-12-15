import { countBillingEntitlementDrift } from "@/server/billing/reconcile";
import { NextResponse } from "next/server";

import type { Prisma } from "@/generated/prisma/client";
import { canInspectCommerce } from "@/server/admin/content-visibility";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import {
  healthFilter, healthTrend, offerQueue, offerVolume, percent, queueScope,
  requestPerformance, sentOffer, type RequestFilters,
} from "@/server/admin/offer-performance";
import { prisma } from "@/lib/prisma";
import { assertMfaSession } from "@/server/admin/mfa";
import {
  PlatformAuthorizationError,
  requirePlatformAdmin,
} from "@/server/auth/require-platform-admin";
import {
  AuthenticationError,
  DatabaseUnavailableError,
} from "@/server/auth/require-user";

const DAY = 86_400_000;
const REQUEST_STATUSES = ["DRAFT", "PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "EXPIRED"] as const;

function parseDate(value: string | null, fallback: Date, end = false) {
  if (!value) return fallback;
  const date = new Date(value + (end ? "T23:59:59.999+03:00" : "T00:00:00+03:00"));
  return Number.isNaN(date.getTime()) ? fallback : date;
}

async function getMetrics(
  db: Prisma.TransactionClient, from: Date, to: Date, filters: RequestFilters, now: Date,
  cohort?: Awaited<ReturnType<typeof requestPerformance>>,
) {
  const range = { gte: from, lte: to };
  const scope = healthFilter(filters);
  // Keep the read workload on one transaction connection. The deployment uses
  // a deliberately small direct-DB pool and a wide Promise.all can starve writes.
  const newUsers = await db.user.count({ where: { createdAt: range, deletedAt: null } });
  const companyRegistrations = await db.company.count({ where: { createdAt: range, deletedAt: null } });
  const companyClosures = await db.company.count({ where: { deletedAt: range } });
  const requests = await db.request.count({ where: { createdAt: range, ...scope } });
  const published = cohort?.published ?? await db.request.count({ where: { publishedAt: range, ...scope } });
  const covered = cohort?.performance.covered ?? await db.request.count({
    where: { publishedAt: range, ...scope, offers: { some: sentOffer } },
  });
  const volume = await offerVolume(db, from, to, filters);
  const noOffer = await db.request.count({ where: queueScope("noOffer", from, to, filters, now) });
  const zeroReach = await db.request.count({ where: queueScope("zeroReach", from, to, filters, now) });
  const openCases = await db.moderationCase.count({ where: { status: { in: ["OPEN", "INVESTIGATING"] } } });
  const failedBilling = await db.billingEvent.count({ where: { status: "FAILED", createdAt: range } });
  return {
    newUsers, companyRegistrations, companyClosures, requests, published, ...volume,
    offerCoverage: percent(covered, published), noOffer, openCases, failedBilling, zeroReach,
  };
}

export async function GET(request: Request) {
  try {
    const admin = await requirePlatformAdmin("analytics.view");
    assertMfaSession(request, admin.id);
    const url = new URL(request.url);
    const requestedDays = Number(url.searchParams.get("days") ?? "30");
    const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;
    const defaultTo = new Date();
    const defaultFrom = new Date(defaultTo.getTime() - days * DAY + 1);
    const from = parseDate(url.searchParams.get("from"), defaultFrom);
    const to = parseDate(url.searchParams.get("to"), defaultTo, true);
    const duration = Math.max(DAY, to.getTime() - from.getTime() + 1);
    const previousFrom = parseDate(url.searchParams.get("previousFrom"), new Date(from.getTime() - duration));
    const previousTo = parseDate(url.searchParams.get("previousTo"), new Date(from.getTime() - 1), true);
    if (from > to || previousFrom > previousTo || duration > 366 * DAY ||
      previousTo.getTime() - previousFrom.getTime() + 1 > 366 * DAY) {
      return NextResponse.json({ ok: false, message: "En fazla 366 günlük geçerli bir tarih aralığı seçin." }, { status: 400 });
    }
    const requestStatus = url.searchParams.get("requestStatus");
    const filters: RequestFilters = {
      city: (url.searchParams.get("city") ?? "").trim().slice(0, 80),
      requestStatus: REQUEST_STATUSES.includes(requestStatus as typeof REQUEST_STATUSES[number]) ? requestStatus as typeof REQUEST_STATUSES[number] : null,
    };
    const canAccessQueue = hasAdminPermission(admin.platformRole, "requests.view")
      && hasAdminPermission(admin.platformRole, "offers.view");
    const queue = url.searchParams.get("queue");
    const headers = { "Cache-Control": "private, no-store" };
    if (queue !== null) {
      if (!canAccessQueue) {
        return NextResponse.json({ ok: false, message: "Talep ve teklif görüntüleme yetkisi gerekiyor." }, { status: 403 });
      }
      const page = Number(url.searchParams.get("page") ?? "1");
      if ((queue !== "all" && queue !== "noOffer" && queue !== "zeroReach") ||
        !Number.isInteger(page) || page < 1 || page > 100_000) {
        return NextResponse.json({ ok: false, message: "Geçersiz liste veya sayfa." }, { status: 400 });
      }
      const where = queueScope(queue, from, to, filters, defaultTo);
      const result = await prisma.$transaction(
        tx => offerQueue(tx, where, queue, page, canInspectCommerce(admin.platformRole)),
        { isolationLevel: "RepeatableRead", timeout: 10_000 },
      );
      return NextResponse.json(result, { headers });
    }
    const result = await prisma.$transaction(async (tx) => {
      const cohort = await requestPerformance(tx, from, to, filters);
      const metrics = await getMetrics(tx, from, to, filters, defaultTo, cohort);
      const previousMetrics = await getMetrics(tx, previousFrom, previousTo, filters, defaultTo);
      const trend = await healthTrend(tx, from, to, filters);
      return { metrics, previousMetrics, trend, performance: cohort.performance, categoryGaps: cohort.categoryGaps };
    }, { isolationLevel: "RepeatableRead", maxWait: 5_000, timeout: 20_000 });
    // Current billing drift is measured once, outside the historical snapshot.
    // A failed scan must not remove the other health metrics or imply zero drift.
    const drift = await countBillingEntitlementDrift().catch((error) => {
      console.error("[admin/health] billing drift scan failed:", error);
      return null;
    });
    return NextResponse.json({
      ok: true,
      lastUpdatedAt: new Date().toISOString(),
      periodDays: days,
      period: { from: from.toISOString(), to: to.toISOString() },
      previousPeriod: { from: previousFrom.toISOString(), to: previousTo.toISOString() },
      filters,
      metrics: {
        ...result.metrics,
        billingDrift: drift ? drift.drifting : -1,
        billingDriftScanned: drift ? drift.scanned : -1,
        billingDriftTruncated: drift ? (drift.truncated ? 1 : 0) : -1,
      },
      previousMetrics: result.previousMetrics,
      trend: result.trend,
      canAccessQueue,
      performance: result.performance,
      categoryGaps: result.categoryGaps,
    }, { headers });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    if (error instanceof PlatformAuthorizationError || (error instanceof Error && error.message === "ADMIN_MFA_REQUIRED")) {
      return NextResponse.json({ ok: false, message: "Sağlık metrikleri için yönetici doğrulaması gerekiyor." }, { status: 403 });
    }
    if (error instanceof DatabaseUnavailableError || isDatabaseCapacityError(error)) {
      console.warn("[admin/health] database capacity temporarily unavailable");
      return NextResponse.json(
        { ok: false, message: "Sağlık metrikleri geçici olarak kullanılamıyor. Lütfen tekrar deneyin." },
        { status: 503, headers: { "Retry-After": "3" } },
      );
    }
    console.error("[admin/health]", error);
    return NextResponse.json({ ok: false, message: "Sağlık metrikleri alınamadı." }, { status: 500 });
  }
}

function isDatabaseCapacityError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? (error as { code?: unknown }).code
    : null;
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return code === "P2024" || code === "P2028" || message.includes("timeout exceeded when trying to connect");
}
