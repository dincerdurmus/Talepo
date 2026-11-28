import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { sendVerificationEmail } from "@/server/auth/email-verification";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";

/** Oturumdaki kullanıcı için doğrulama e-postasını (yeniden) gönderir. */
export async function POST() {
  try {
    const user = await requireUser();
    assertRateLimit({
      key: `auth.email.send:user:${user.id}`,
      limit: 3,
      windowMs: 10 * 60_000,
    });
    const result = await sendVerificationEmail(user.id);
    if (result.status === "ALREADY_VERIFIED") {
      return NextResponse.json({ ok: true, alreadyVerified: true, message: "E-posta adresiniz zaten doğrulanmış." });
    }
    if (result.status === "NOT_SENT") {
      return NextResponse.json(
        { ok: false, message: "Doğrulama e-postası şu anda gönderilemiyor. Lütfen daha sonra tekrar deneyin." },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: true, message: "Doğrulama bağlantısı e-posta adresinize gönderildi. Gelen kutunuzu ve spam klasörünü kontrol edin." });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return NextResponse.json({ ok: false, message: error.userMessage }, { status: 429 });
    }
    console.error("[auth/email/send]", error);
    return NextResponse.json({ ok: false, message: "Doğrulama e-postası gönderilemedi." }, { status: 500 });
  }
}
