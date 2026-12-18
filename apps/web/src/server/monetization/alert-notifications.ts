import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import { prisma } from "@/lib/prisma";
import { attributedRequestDetailHref } from "@/server/offer/attributed-request-href";

import { matchRequestToAlertRules } from "./alert-matching";
import { publicRequestWhere } from "@/server/request/public-visibility";
import { REVIEW_HOLD_GUARD } from "@/lib/request/review-hold";

const NOTIFY_ROLES = COMPANY_STORED_WRITE_ROLES;

/**
 * Deliver in-app notifications for alert rule matches on publish.
 * USER alerts → target user only (never the request author).
 * COMPANY alerts → company members (owner and operating members, including legacy member aliases), skipping the publisher.
 * Action URLs carry a per-user signed FOLLOW attribution touch.
 * Dedupe on user+request+alert name (tokens change; do not key on full actionUrl).
 * Non-blocking — failures must not break request publish.
 */
export async function deliverAlertRuleNotifications(
  requestId: string,
  allowedCompanies?: ReadonlySet<string>,
): Promise<{ created: number; skipped: number }> {
  const matches = (await matchRequestToAlertRules(requestId)).filter(match =>
    !allowedCompanies || match.ownerType === "USER" ||
    (match.companyId && allowedCompanies.has(match.companyId)));
  if (matches.length === 0) return { created: 0, skipped: 0 };

  const request = await prisma.request.findUnique({
    where: { id: requestId, ...REVIEW_HOLD_GUARD, AND: [publicRequestWhere()] },
    select: {
      id: true,
      title: true,
      city: true,
      createdById: true,
      category: { select: { name: true } },
    },
  });

  if (!request) return { created: 0, skipped: 0 };

  const location = [request.category.name, request.city].filter(Boolean).join(" — ");
  let created = 0;
  let skipped = 0;

  const title = "Yeni talep alarmınızla eşleşti";
  const batchSize = 500;
  for (let i = 0; i < matches.length; i += batchSize) {
    const batch = matches.slice(i, i + batchSize);
    const companyIds = [...new Set(batch.flatMap(m => m.companyId ? [m.companyId] : []))];
    const members = companyIds.length ? await prisma.companyMember.findMany({
      where: {
        companyId: { in: companyIds },
        status: "ACTIVE",
        role: { in: [...NOTIFY_ROLES] },
      },
      select: { companyId: true, userId: true },
    }) : [];
    const recipients = new Map<string, string[]>();
    for (const member of members) {
      const ids = recipients.get(member.companyId) ?? [];
      ids.push(member.userId);
      recipients.set(member.companyId, ids);
    }
    const deliveries = batch.flatMap(match => {
      if (match.ownerType === "USER" && match.userId) {
        return [{ userId: match.userId, match }];
      }
      if (match.ownerType !== "COMPANY" || !match.companyId) {
        skipped++;
        return [];
      }
      return (recipients.get(match.companyId) ?? []).map(userId => ({ userId, match }));
    });

    for (let start = 0; start < deliveries.length; start += batchSize) {
      const slice = deliveries.slice(start, start + batchSize);
      // Existing notifications predate deterministic ids. Keep the previous
      // per-request, per-recipient, per-workspace and alert-name semantics.
      const sent = await prisma.notification.findMany({
        where: { requestId: request.id, title, userId: { in: slice.map(item => item.userId) } },
        select: { userId: true, companyId: true, message: true },
      });
      const pending: Prisma.NotificationCreateManyInput[] = [];
      for (const { userId, match } of slice) {
        const companyId = match.companyId;
        const suffix = `(${match.alertRuleName})`;
        if (userId === request.createdById || sent.some(row =>
          row.userId === userId && row.companyId === companyId && row.message.endsWith(suffix))) {
          skipped++;
          continue;
        }
        const key = JSON.stringify([request.id, userId, companyId, match.alertRuleName]);
        pending.push({
          id: "alert-" + createHash("sha256").update(key).digest("hex"),
          userId, companyId, requestId: request.id,
          type: "GENERAL", title,
          message: `${request.title}${location ? ` · ${location}` : ""} ${suffix}`,
          actionUrl: attributedRequestDetailHref({
            userId, requestId: request.id, source: "FOLLOW", alertRuleId: match.alertRuleId,
          }),
        });
      }
      if (pending.length) {
        // Concurrent publish/retry calls share the same notification primary key.
        const written = await prisma.notification.createMany({ data: pending, skipDuplicates: true });
        created += written.count;
        skipped += pending.length - written.count;
      }
    }
  }

  return { created, skipped };
}
