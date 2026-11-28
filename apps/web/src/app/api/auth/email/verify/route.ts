import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { EmailVerificationError, verifyEmailWithToken } from "@/server/auth/email-verification";

/** E-postadaki bağlantının taşıdığı jetonu doğrular. Oturum gerekmez. */
export async function POST(request: Request) {
  try {
    assertRateLimit({
      key: clientKeyFromRequest(request, "auth.email.verify"),
      limit: 20,
      windowMs: 60_000,
    });
    const body = (await request.json()) as { token?: unknown };
    const token = typeof body.token === "string" ? body.token : "";
    const result = await verifyEmailWithToken(token);
    return NextResponse.json({
      ok: true,
      alreadyVerified: result.alreadyVerified,
      message: result.alreadyVerified ? "E-posta adresiniz zaten doğrulanmış." : "E-posta adresiniz doğrulandı.",
    });
  } catch (error) {
    if (error instanceof EmailVerificationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: error.status });
    }
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return NextResponse.json({ ok: false, message: error.userMessage }, { status: 429 });
    }
    console.error("[auth/email/verify]", error);
    return NextResponse.json({ ok: false, message: "E-posta doğrulanamadı." }, { status: 500 });
  }
}
