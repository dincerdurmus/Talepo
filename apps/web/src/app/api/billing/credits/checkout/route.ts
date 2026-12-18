import { NextResponse } from "next/server";

import { BillingError } from "@/lib/billing/errors";
import { isOfferPackId } from "@/lib/membership/plans";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { safeErrorResponse } from "@/lib/observability/errors";
import {
  assertRateLimit,
  clientKeyFromRequest,
  userKey,
} from "@/lib/observability/rate-limit";
import { requireUser } from "@/server/auth/require-user";
import { createCreditCheckout } from "@/server/billing/create-credit-checkout";

export async function POST(request: Request) {
  try {
    assertRateLimit({
      key: clientKeyFromRequest(request, "billing.credits"),
      limit: 10,
      windowMs: 60_000,
    });

    const user = await requireUser();
    assertRateLimit({
      key: userKey("billing.credits", user.id),
      limit: 5,
      windowMs: 60_000,
    });

    const body = await request.json().catch(() => null);
    const packId = body?.packId;
    if (!isOfferPackId(packId)) {
      return NextResponse.json(
        { ok: false, message: "Geçersiz paket." },
        { status: 400 },
      );
    }

    const origin = new URL(request.url).origin;
    const ctx = await resolveEntitlements(user.id, await getCompanyContextOptions());
    if (ctx.quota.isUnlimited) {
      return NextResponse.json({ ok: false, message: "Planınızda teklif hakkı zaten sınırsız." }, { status: 409 });
    }
    const subject = ctx.subject.type === "company"
      ? { type: "COMPANY" as const, id: ctx.subject.id }
      : { type: "USER" as const, id: user.id };
    const session = await createCreditCheckout({
      actorUserId: user.id,
      subject,
      packId,
      confirmedKurus: body.confirmedKurus,
      successUrl: `${origin}/panel/plan?billing=pending&credits=1`,
      cancelUrl: `${origin}/panel/plan?billing=cancel`,
    });

    return NextResponse.json({
      ok: true,
      checkoutUrl: session.checkoutUrl,
      providerSessionId: session.providerSessionId,
      checkoutFormContent: session.checkoutFormContent,
      token: session.token,
      status: "PENDING",
      credits: session.credits,
      message:
        "Kredi ödemesi doğrulanana kadar (webhook) kotaya eklenmez.",
    });
  } catch (error) {
    if (error instanceof BillingError) {
      return safeErrorResponse(error, {
        service: "billing",
        event: "billing.credit.checkout.failed",
      });
    }
    return safeErrorResponse(error, {
      service: "billing",
      event: "billing.credit.checkout.failed",
    });
  }
}
