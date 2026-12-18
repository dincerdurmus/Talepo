import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import {
  COMPANY_CONTEXT_COOKIE,
  getCompanyContextOptions,
  PERSONAL_CONTEXT_VALUE,
} from "@/lib/membership/company-context";
import {
  isMockCreditPurchaseAllowed,
  isMockUpgradeAllowed,
  PAYMENT_REQUIRED_MESSAGE,
} from "@/lib/membership/billing-gates";
import {
  OFFER_CREDIT_PACKS,
  isOfferPackId,
  getAvailablePlans,
  PLAN_DEFINITIONS,
  planTierRank,
  type PlanTierId,
} from "@/lib/membership/plans";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { toEntitlementDTO } from "@/lib/membership/serialize";
import { DomainErrorCode } from "@/lib/observability/errors";
import { safeErrorResponse } from "@/lib/observability/errors";
import type { EntitlementContext } from "@/lib/membership/types";
import { prisma } from "@/lib/prisma";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { assertCanMutateBilling } from "@/server/billing/assert-billing-permission";
import type { BillingSubjectRef } from "@/lib/billing/types";
import {
  onCompanyPlanActivated,
  onProfessionalActivated,
} from "@/server/membership/professional-activated";

function billingSubjectFromEntitlements(
  ctx: EntitlementContext,
): BillingSubjectRef {
  return ctx.subject.type === "company"
    ? { type: "COMPANY", id: ctx.subject.id }
    : { type: "USER", id: ctx.userId };
}

export async function GET() {
  try {
    const user = await requireUser();
    const entitlements = await resolveEntitlements(
      user.id,
      await getCompanyContextOptions(),
    );

    let companies: { id: string; name: string }[] = [];
    try {
      const memberships = await prisma.companyMember.findMany({
        where: {
          userId: user.id,
          status: "ACTIVE",
          company: {
            deletedAt: null,
            status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
          },
        },
        orderBy: { joinedAt: "desc" },
        select: {
          company: { select: { id: true, name: true } },
        },
      });
      companies = memberships.map((item) => ({
        id: item.company.id,
        name: item.company.name,
      }));
    } catch (error) {
      console.error("[membership] Firma listesi alınamadı:", error);
    }

    return NextResponse.json({
      ok: true,
      membershipNumber: user.membershipNumber ?? null,
      entitlements: toEntitlementDTO(entitlements),
      companies,
      membership: {
        userId: entitlements.userId,
        planTier: entitlements.effectivePlanTier,
        planLabel: entitlements.planLabel,
        monthlyOfferQuota: entitlements.quota.limit,
        bonusOfferCredits: entitlements.quota.bonusCredits,
        usedOffersThisMonth: entitlements.quota.used,
        remainingOffers: entitlements.quota.remaining,
        instantRequestAccess: entitlements.features.instant_request_access,
        requestAccessDelayHours: entitlements.requestAccessDelayHours,
        companyId:
          entitlements.subject.type === "company" ? entitlements.subject.id : null,
        companyName:
          entitlements.subject.type === "company"
            ? (entitlements.subject.name ?? null)
            : null,
        storedPlanTier: entitlements.storedPlanTier,
        isExpired: entitlements.isExpired,
        expiresAt: entitlements.expiresAt,
      },
      plans: getAvailablePlans(),
      creditPacks: OFFER_CREDIT_PACKS,
      mockUpgradeEnabled: isMockUpgradeAllowed(),
      mockCreditsEnabled: isMockCreditPurchaseAllowed(),
    });
  } catch (error) {
    return safeErrorResponse(error, {
      service: "membership",
      event: "membership.read.failed",
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = (await request.json()) as {
      action?: string;
      planTier?: PlanTierId;
      pack?: keyof typeof OFFER_CREDIT_PACKS;
      attempt?: string;
      companyId?: string | null;
    };

    if (body.action === "set-company-context") {
      const response = NextResponse.json({
        ok: true,
        message: body.companyId
          ? "Firma bağlamı güncellendi."
          : "Kişisel hesap bağlamına geçildi.",
      });

      if (body.companyId) {
        const membership = await prisma.companyMember.findFirst({
          where: {
            userId: user.id,
            companyId: body.companyId,
            status: "ACTIVE",
            company: {
              deletedAt: null,
              status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
            },
          },
          select: { companyId: true },
        });

        if (!membership) {
          return NextResponse.json(
            {
              ok: false,
              code: DomainErrorCode.COMPANY_SCOPE_VIOLATION,
              message: "Bu firmaya erişiminiz yok.",
            },
            { status: 403 },
          );
        }

        response.cookies.set(COMPANY_CONTEXT_COOKIE, body.companyId, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 180,
        });
      } else {
        response.cookies.set(COMPANY_CONTEXT_COOKIE, PERSONAL_CONTEXT_VALUE, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          maxAge: 60 * 60 * 24 * 180,
        });
      }

      return response;
    }

    if (body.action === "upgrade" && body.planTier) {
      const ctx = await resolveEntitlements(
        user.id,
        await getCompanyContextOptions(),
      );
      await assertCanMutateBilling({
        actorUserId: user.id,
        subject: billingSubjectFromEntitlements(ctx),
      });

      if (!isMockUpgradeAllowed()) {
        return NextResponse.json(
          {
            ok: false,
            code: "PAYMENT_REQUIRED",
            message: PAYMENT_REQUIRED_MESSAGE,
          },
          { status: 402 },
        );
      }

      const tier = body.planTier;
      if (tier !== "STANDARD" && tier !== "PROFESSIONAL") {
        return NextResponse.json({ ok: false, message: "Geçersiz plan." }, { status: 400 });
      }

      if (
        tier !== "STANDARD" &&
        planTierRank(tier) <= planTierRank(ctx.effectivePlanTier)
      ) {
        return NextResponse.json(
          {
            ok: false,
            message: "Yalnızca daha üst bir plana yükseltme yapılabilir.",
          },
          { status: 400 },
        );
      }

      const expiresAt = new Date();
      expiresAt.setMonth(expiresAt.getMonth() + 1);

      if (ctx.subject.type === "company") {
        await prisma.company.update({
          where: { id: ctx.subject.id },
          data: {
            planTier: tier,
            planExpiresAt: tier === "STANDARD" ? null : expiresAt,
          },
        });
        void onCompanyPlanActivated({ companyId: ctx.subject.id, planTier: tier });
      } else {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            planTier: tier,
            planExpiresAt: tier === "STANDARD" ? null : expiresAt,
          },
        });
        void onProfessionalActivated({ userId: user.id, planTier: tier });
      }

      return NextResponse.json({
        ok: true,
        message: `${PLAN_DEFINITIONS[tier].label} planına geçildi (mock/dev).`,
      });
    }

    if (body.action === "buy-credits" && body.pack) {
      const ctx = await resolveEntitlements(
        user.id,
        await getCompanyContextOptions(),
      );
      await assertCanMutateBilling({
        actorUserId: user.id,
        subject: billingSubjectFromEntitlements(ctx),
      });

      if (!isMockCreditPurchaseAllowed()) {
        return NextResponse.json(
          {
            ok: false,
            code: "PAYMENT_REQUIRED",
            message: PAYMENT_REQUIRED_MESSAGE,
          },
          { status: 402 },
        );
      }

      if (ctx.quota.isUnlimited) {
        return NextResponse.json({ ok: false, message: "Planınızda teklif hakkı zaten sınırsız." }, { status: 409 });
      }
      if (!isOfferPackId(body.pack)) {
        return NextResponse.json({ ok: false, message: "Geçersiz paket." }, { status: 400 });
      }

      const pack = OFFER_CREDIT_PACKS[body.pack];
      const attempt = body.attempt ?? randomUUID();
      if (typeof attempt !== "string" || !/^[a-f0-9-]{36}$/i.test(attempt)) {
        return NextResponse.json({ ok: false, message: "İşlem kimliği geçersiz." }, { status: 400 });
      }
      const subject = billingSubjectFromEntitlements(ctx);
      const { applyCanonicalBillingEvent } = await import("@/server/billing/apply-billing-event");
      await applyCanonicalBillingEvent({
        eventType: "CREDIT_PURCHASED", provider: "mock", subject, occurredAt: new Date(),
        providerEventId: ["offer", "mock", subject.type, subject.id, body.pack, attempt].join(":"),
        creditPackId: body.pack, credits: pack.credits, safeMetadata: { simulation: true, priceUsd: pack.priceUsd },
      });

      return NextResponse.json({
        ok: true,
        message: `${pack.label} hesabınıza eklendi. Test işlemi için ücret alınmadı.`,
      });
    }

    return NextResponse.json({ ok: false, message: "Geçersiz işlem." }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return safeErrorResponse(error, {
        service: "membership",
        event: "membership.write.failed",
      });
    }

    return safeErrorResponse(error, {
      service: "membership",
      event: "membership.write.failed",
    });
  }
}
