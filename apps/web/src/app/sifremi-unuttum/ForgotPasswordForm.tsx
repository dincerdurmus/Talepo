"use client";

import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { CircleCheck, LockKeyhole, Mail } from "lucide-react";

import { StatusAction, StatusSurface } from "@/components/auth/StatusSurface";
import styles from "@/components/auth/StatusSurface.module.css";
import auth from "@/components/auth/AuthSurface.module.css";
import { authPageHref } from "@/lib/auth/return-path";

/**
 * ŞİFREMİ UNUTTUM (2026-09-15).
 *
 * Sayfa, e-postanın kayıtlı olup olmadığını ASLA göstermez: başarı ekranı
 * her iki durumda da aynıdır. Uç nokta da aynı cevabı döner; iki yüzeyin
 * birbiriyle çelişmemesi bilinçlidir, yoksa arayüz sunucunun sakladığı
 * bilgiyi sızdırırdı.
 */
export function ForgotPasswordForm({ available, support }: { available: boolean; support: string | null }) {
  const loginHref = authPageHref("/giris", useSearchParams().get("callbackUrl"));
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setError(data.message ?? "İstek gönderilemedi. Tekrar deneyin.");
        return;
      }
      setSent(true);
    } catch {
      setError("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
    } finally {
      setLoading(false);
    }
  }

  if (!available) {
    return (
      <StatusSurface title="Şifre yenileme şu anda kapalı" badge={<LockKeyhole aria-hidden="true" />}>
        <p>Şu anda sıfırlama e-postası gönderemiyoruz. Daha sonra tekrar deneyin.</p>
        <p>Sosyal hesabınızla kaydolduysanız aynı hesapla giriş yapabilirsiniz.</p>
        <StatusAction href={loginHref}>Giriş seçeneklerine dön</StatusAction>
        {support && <a className={styles.secondary} href={"mailto:" + support}>Destek ekibine yaz</a>}
      </StatusSurface>
    );
  }

  if (sent) {
    return (
      <StatusSurface title="E-postanızı kontrol edin" badge={<CircleCheck aria-hidden="true" />}>
        <p>
          Bu adresle bir şifre oluşturduysanız gelen kutunuza ve spam klasörüne bakın.
          Sıfırlama bağlantısı bir saat geçerlidir.
        </p>
        <p>Sosyal hesabınızla kaydolduysanız aynı hesapla giriş yapabilirsiniz.</p>
        <StatusAction href={loginHref}>Giriş ekranına dön</StatusAction>
        <button type="button" className={styles.secondary}
          onClick={() => { setSent(false); setError(null); }}>
          E-posta adresini düzelt
        </button>
      </StatusSurface>
    );
  }

  return (
    <StatusSurface title="Şifrenizi mi unuttunuz?" loginHref={loginHref}>
      <p>Şifrenizi yenilemek için hesabınızın e-posta adresini yazın.</p>
      <form onSubmit={handleSubmit}>
        <div className={auth.field}>
          <label htmlFor="email" className="sr-only">E-posta</label>
          <Mail aria-hidden="true" strokeWidth={1.7} />
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="E-posta adresiniz"
          />
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={loading} aria-busy={loading} className={auth.submit}>
          {loading ? "Gönderiliyor…" : "Sıfırlama bağlantısı gönder"}
        </button>
      </form>
      <p className={auth.help}>Sosyal hesabınızla kaydolduysanız aynı hesapla giriş yapabilirsiniz.</p>
    </StatusSurface>
  );
}
