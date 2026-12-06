import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { prisma } from "@/lib/prisma";
import { isVerifiedEmailRequired } from "@/server/auth/email-verification";

/**
 * A temporary moderation restriction blocks marketplace writes while keeping
 * account access intact. The expiry is evaluated on every protected action.
 */
export async function assertUserCanAct(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      moderationRestrictedUntil: true,
      emailVerified: true,
      _count: { select: { accounts: true } },
    },
  });

  if (user?.moderationRestrictedUntil && user.moderationRestrictedUntil > new Date()) {
    throw new DomainError({
      code: DomainErrorCode.FORBIDDEN,
      userMessage: "Hesabınız geçici olarak işlem yapmaya kısıtlandı. Destek ekibiyle iletişime geçebilirsiniz.",
      status: 403,
    });
  }
  /**
   * DOĞRULANMIŞ E-POSTA ZORUNLULUĞU (2026-11-28) — anahtar kapalıyken hiçbir
   * şey değişmez. `REQUIRE_VERIFIED_EMAIL=true` olduğunda, e-postası
   * doğrulanmamış ve dış sağlayıcıyla (Google vb.) bağlı olmayan hesap talep
   * ve teklif yazamaz. Dış sağlayıcı adresi zaten doğrulamıştır.
   */
  if (
    isVerifiedEmailRequired() &&
    user &&
    !user.emailVerified &&
    user._count.accounts === 0
  ) {
    throw new DomainError({
      code: DomainErrorCode.EMAIL_NOT_VERIFIED,
      userMessage:
        "Devam etmek için e-posta adresinizi doğrulayın. Profil > Güvenlik bölümünden doğrulama bağlantısı isteyebilirsiniz.",
      status: 403,
    });
  }
}
