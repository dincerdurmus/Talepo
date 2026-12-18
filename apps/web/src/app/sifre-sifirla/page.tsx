"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { CircleCheck, Link2Off, LockKeyhole } from "lucide-react";

import { authPageHref } from "@/lib/auth/return-path";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { StatusAction, StatusSurface } from "@/components/auth/StatusSurface";
import styles from "@/components/auth/StatusSurface.module.css";
import auth from "@/components/auth/AuthSurface.module.css";

/**
 * ŞİFRE SIFIRLAMA (2026-09-15).
 *
 * Jeton URL'den okunur ve yalnız sunucuya geri gönderilir; istemci onu
 * çözmeye ya da içindeki kimliği göstermeye çalışmaz. Geçersiz/süresi
 * dolmuş jeton için sunucu TEK ve AYNI mesajı döner — hangi kullanıcıya
 * ait olduğu ya da neden geçersiz olduğu sızdırılmaz.
 */
export default function SifreSifirlaPage() {
  return (
    <Suspense fallback={<StatusSurface title="Form yükleniyor…" />}>
      <SifreSifirlaContent />
    </Suspense>
  );
}

function SifreSifirlaContent() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const loginHref = authPageHref("/giris", params.get("callbackUrl"));
  const forgotHref = authPageHref("/sifremi-unuttum", params.get("callbackUrl"));

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLink, setNeedsLink] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setNeedsLink(false);
    if (newPassword.length > 128) {
      setError("Şifre en fazla 128 karakter olabilir.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Şifreler eşleşmiyor. İkinci şifreyi kontrol edin.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword, confirmPassword }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setNeedsLink(response.status === 400);
        setError(data.message ?? "Şifre sıfırlanamadı.");
        return;
      }
      setDone(true);
    } catch {
      setError("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <StatusSurface title="Bağlantı geçersiz" badge={<Link2Off aria-hidden="true" />}>
        <p>Sıfırlama bağlantısı eksik görünüyor. Yeni bir bağlantı isteyin.</p>
        <StatusAction href={forgotHref}>Yeni bağlantı iste</StatusAction>
      </StatusSurface>
    );
  }

  if (done) {
    return (
      <StatusSurface title="Şifreniz güncellendi" badge={<CircleCheck aria-hidden="true" />}>
        <p>Yeni şifrenizle giriş yapabilirsiniz. Bu bağlantı artık geçersizdir.</p>
        <StatusAction href={loginHref}>Giriş yap</StatusAction>
      </StatusSurface>
    );
  }

  return (
    <StatusSurface title="Yeni şifre belirleyin">
      <p>8–128 karakterlik bir şifre seçin. Bağlantı bir saat geçerlidir ve yalnızca bir kez kullanılabilir.</p>
      <form onSubmit={handleSubmit}>
        <div className={auth.field}>
          <label htmlFor="newPassword" className="sr-only">Yeni şifre</label>
          <LockKeyhole aria-hidden="true" strokeWidth={1.7} />
          <PasswordInput
            id="newPassword"
            name="newPassword"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Yeni şifreniz"
            wrapClassName={auth.secret}
          />
        </div>
        <div className={auth.field}>
          <label htmlFor="confirmPassword" className="sr-only">Yeni şifre (tekrar)</label>
          <LockKeyhole aria-hidden="true" strokeWidth={1.7} />
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Yeni şifreniz (tekrar)"
            wrapClassName={auth.secret}
          />
        </div>
        {error && (
          <div role="alert">
            <p>{error}</p>
            {needsLink && (
              <Link href={forgotHref} className={styles.secondary}>
                Yeni sıfırlama bağlantısı iste
              </Link>
            )}
          </div>
        )}
        <button type="submit" disabled={loading} aria-busy={loading} className={auth.submit}>
          {loading ? "Güncelleniyor…" : "Şifremi güncelle"}
        </button>
      </form>
      <Link href={loginHref} className={styles.secondary}>Girişe dön</Link>
    </StatusSurface>
  );
}
