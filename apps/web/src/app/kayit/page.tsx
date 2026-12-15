"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Check } from "lucide-react";
import { signIn } from "next-auth/react";
import { AuthField, AuthLoading, AuthSubmit, AuthSurface, TermsLink } from "@/components/auth/AuthSurface";
import styles from "@/components/auth/AuthSurface.module.css";
import { authReturnPath } from "@/lib/auth/return-path";
import { getAuthErrorMessage } from "@/lib/auth-errors";

function KayitPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Yarım kalan talep akışı buraya callbackUrl ile gelir — kayıt sonrası
  // kullanıcı kaldığı yere döner (kurucu, 2026-08-23).
  const callbackUrl = authReturnPath(searchParams.get("callbackUrl"));
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const authError = getAuthErrorMessage(searchParams.get("error"));

  async function onEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setHint(null);

    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "");
    const phone = String(form.get("phone") ?? "");
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");

    try {
      if (password.length > 128) {
        setHint("Şifre en fazla 128 karakter olabilir.");
        return;
      }
      if (password !== confirmPassword) {
        setHint("Şifreler eşleşmiyor. İkinci şifreyi kontrol edin.");
        return;
      }
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          phone,
          email,
          password,
          confirmPassword,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
      };

      if (!response.ok || !data.ok) {
        setHint(data.message ?? "Kayıt tamamlanamadı.");
        return;
      }

      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
        callbackUrl,
      });

      if (!result || result.error) {
        setHint(
          "Hesabınız oluşturuldu. Aşağıdaki bağlantıdan giriş yapabilirsiniz.",
        );
        return;
      }

      router.push(authReturnPath(result.url || callbackUrl, window.location.origin));
      router.refresh();
    } catch {
      setHint("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }


  return (
    <AuthSurface mode="register" callbackUrl={callbackUrl} busy={busy}
      notice={authError && !hint ? <p role="alert">{authError}</p> : undefined}>
      <form onSubmit={onEmailSubmit}>
        <div className={styles.pair}>
          <AuthField name="name" type="text" autoComplete="name" minLength={2} maxLength={120} />
          <AuthField name="phone" type="tel" autoComplete="tel" maxLength={40} />
        </div>
        <AuthField name="email" type="email" autoComplete="email" maxLength={160} />
        <div className={styles.pair}>
          <AuthField name="password" autoComplete="new-password" minLength={8} maxLength={128}
            aria-describedby="password-help" />
          <AuthField name="confirmPassword" autoComplete="new-password" minLength={8} maxLength={128} />
        </div>
        <p id="password-help" className={styles.help}>Şifreniz 8–128 karakter olmalı.</p>
        <label className={styles.terms}>
          <input id="terms" name="terms" type="checkbox" required />
          <Check aria-hidden="true" size={15} strokeWidth={3} />
          <span><TermsLink>Kullanım koşullarını</TermsLink> kabul ediyorum.</span>
        </label>
        {hint && <p role="alert">{hint}</p>}
        <AuthSubmit mode="register" busy={busy} />
      </form>
    </AuthSurface>
  );
}

export default function KayitPage() {
  return (
    <Suspense fallback={<AuthLoading mode="register" />}>
      <KayitPageInner />
    </Suspense>
  );
}
