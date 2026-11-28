import { createHmac, timingSafeEqual } from "node:crypto";

import { createSubsystemLogger } from "@/lib/observability/logger";
import { prisma } from "@/lib/prisma";
import { resolveAppBaseUrl, sendEmail } from "@/server/email/email-transport";

/**
 * E-POSTA DOĞRULAMA — VERİTABANI TABLOSU OLMADAN (2026-11-28).
 *
 * Ölçülen kusur (popülasyon simülasyonu): 297 hesap gerçek kayıt ucundan
 * açıldı, hiçbirinin e-postası doğrulanmadı ve hepsi talep yayınlayıp teklif
 * verebildi. Profil ekranı "E-posta doğrulanmadı" diyordu ama doğrulatacak
 * bir yol yoktu.
 *
 * Şifre sıfırlamayla aynı kalıp (password-reset.ts): imzalı, süreli jeton.
 *   - SÜRELİ: bitiş zamanı jetonun içindedir ve imzalıdır.
 *   - ADRESE BAĞLI: jeton, kullanıcının O ANKİ e-posta adresinin parmak izini
 *     taşır. Adres değişirse eski bağlantı ölür.
 *   - TEKRAR GÜVENLİ: ikinci tıklama zarar vermez; hesap zaten doğrulanmıştır.
 *
 * FAIL-CLOSED. `NEXTAUTH_SECRET` yoksa jeton üretilmez ve doğrulanmaz.
 *
 * ZORUNLULUK AYRI BİR ANAHTARDIR. Bu modül doğrulamayı MÜMKÜN kılar. Talep
 * ve teklif için zorunlu tutulması `REQUIRE_VERIFIED_EMAIL=true` ile açılır
 * (assert-user-can-act.ts). Anahtar varsayılan olarak kapalıdır, çünkü
 * e-posta sağlayıcısı bağlı değilken zorunluluk herkesi kilitler.
 */

const log = createSubsystemLogger("auth.email-verification");

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_VERSION = "ev1";

export class EmailVerificationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "EmailVerificationError";
  }
}

function signingSecret(): string | null {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function emailFingerprint(email: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`email:${email.trim().toLowerCase()}`)
    .digest("base64url")
    .slice(0, 22);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function issueEmailVerificationToken(input: {
  userId: string;
  email: string;
  now?: number;
}): string | null {
  const secret = signingSecret();
  if (!secret) {
    log.error("auth.email_verification.secret_missing", {
      outcome: "failure",
      context: { stage: "issue" },
    });
    return null;
  }
  const expiresAt = (input.now ?? Date.now()) + TOKEN_TTL_MS;
  const payload = [
    TOKEN_VERSION,
    input.userId,
    String(expiresAt),
    emailFingerprint(input.email, secret),
  ].join(":");
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  return `${encoded}.${sign(encoded, secret)}`;
}

function readToken(token: string, now: number): { userId: string; fingerprint: string } | null {
  const secret = signingSecret();
  if (!secret) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!safeEqual(signature, sign(encoded, secret))) return null;
  let payload: string;
  try {
    payload = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
  const [version, userId, expiresAtRaw, fingerprint] = payload.split(":");
  if (version !== TOKEN_VERSION || !userId || !expiresAtRaw || !fingerprint) return null;
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { userId, fingerprint };
}

export type SendVerificationResult =
  | { status: "SENT" }
  | { status: "ALREADY_VERIFIED" }
  | { status: "NOT_SENT"; reason: "NO_EMAIL" | "NO_SECRET" | "TRANSPORT_UNAVAILABLE" };

/** Kayıt sonrasında ve "yeniden gönder" isteğinde çağrılır. Asla fırlatmaz. */
export async function sendVerificationEmail(userId: string): Promise<SendVerificationResult> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, emailVerified: true, status: true },
    });
    if (!user?.email || user.status === "DELETED") return { status: "NOT_SENT", reason: "NO_EMAIL" };
    if (user.emailVerified) return { status: "ALREADY_VERIFIED" };
    const token = issueEmailVerificationToken({ userId: user.id, email: user.email });
    if (!token) return { status: "NOT_SENT", reason: "NO_SECRET" };
    const url = `${resolveAppBaseUrl()}/eposta-dogrula?token=${encodeURIComponent(token)}`;
    const result = await sendEmail({
      to: user.email,
      subject: "Talepo e-posta doğrulama",
      text: [
        `Merhaba${user.name ? ` ${user.name}` : ""},`,
        "",
        "Talepo hesabınızın e-posta adresini doğrulamak için aşağıdaki bağlantıyı açın:",
        url,
        "",
        "Bağlantı 24 saat geçerlidir.",
        "Bu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz.",
        "",
        "Talepo",
      ].join("\n"),
    });
    if (!result.sent) {
      log.info("auth.email_verification.requested", {
        outcome: "skipped",
        context: { reason: result.reason },
      });
      return { status: "NOT_SENT", reason: "TRANSPORT_UNAVAILABLE" };
    }
    log.info("auth.email_verification.requested", {
      outcome: "success",
      context: { recipientDomain: user.email.split("@")[1] ?? "?" },
    });
    return { status: "SENT" };
  } catch (error) {
    log.warn("auth.email_verification.send_failed", {
      outcome: "failure",
      context: { errorName: error instanceof Error ? error.name : "unknown" },
    });
    return { status: "NOT_SENT", reason: "TRANSPORT_UNAVAILABLE" };
  }
}

const INVALID_LINK = "Doğrulama bağlantısı geçersiz ya da süresi dolmuş. Profilinizden yeni bir bağlantı isteyin.";

export async function verifyEmailWithToken(token: string): Promise<{ alreadyVerified: boolean }> {
  const parsed = readToken(token.trim(), Date.now());
  if (!parsed) throw new EmailVerificationError(INVALID_LINK);
  const secret = signingSecret();
  if (!secret) throw new EmailVerificationError(INVALID_LINK);
  const user = await prisma.user.findUnique({
    where: { id: parsed.userId },
    select: { id: true, email: true, emailVerified: true, status: true },
  });
  if (!user?.email || user.status === "DELETED") throw new EmailVerificationError(INVALID_LINK);
  if (!safeEqual(parsed.fingerprint, emailFingerprint(user.email, secret))) {
    throw new EmailVerificationError(INVALID_LINK);
  }
  if (user.emailVerified) return { alreadyVerified: true };
  await prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  log.info("auth.email_verification.verified", { outcome: "success", userId: user.id });
  return { alreadyVerified: false };
}

/** Zorunluluk anahtarı. Varsayılan kapalı; bkz. modül başlığı. */
export function isVerifiedEmailRequired(): boolean {
  return process.env.REQUIRE_VERIFIED_EMAIL === "true";
}
