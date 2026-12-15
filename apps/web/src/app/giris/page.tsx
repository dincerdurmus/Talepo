"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { signIn } from "next-auth/react";
import { AuthField, AuthLoading, AuthSubmit, AuthSurface } from "@/components/auth/AuthSurface";
import styles from "@/components/auth/AuthSurface.module.css";
import { authPageHref, authReturnPath } from "@/lib/auth/return-path";
import { getAuthErrorMessage } from "@/lib/auth-errors";

export default function GirisPage() {
  return (
    <Suspense fallback={<AuthLoading mode="login" />}>
      <GirisPageContent />
    </Suspense>
  );
}

function GirisPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authError = getAuthErrorMessage(searchParams.get("error"));
  const callbackUrl = authReturnPath(searchParams.get("callbackUrl"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  async function onEmailSignIn(event: FormEvent) {
    event.preventDefault();
    if (emailBusy) return;
    setEmailBusy(true);
    setEmailError(null);

    try {
      const result = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
        callbackUrl,
      });

      if (!result || result.error) {
        setEmailError(
          result?.error === "CredentialsSignin"
            ? "E-posta veya şifre hatalı."
            : getAuthErrorMessage(result?.error) ?? "Giriş yapılamadı.",
        );
        return;
      }

      router.push(authReturnPath(result.url || callbackUrl, window.location.origin));
      router.refresh();
    } catch {
      setEmailError("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setEmailBusy(false);
    }
  }


  const notice = !emailError && (authError
    ? <p role="alert">{authError}</p>
    : searchParams.get("reason") === "password-changed" &&
      <p role="status">Şifreniz değişti. Yeni şifrenizle giriş yapabilirsiniz.</p>);

  return (
    <AuthSurface mode="login" callbackUrl={callbackUrl} busy={emailBusy} notice={notice}>
      <form onSubmit={onEmailSignIn}>
        <AuthField name="email" type="email" autoComplete="email" value={email}
          onChange={(event) => setEmail(event.target.value)} />
        <AuthField name="password" autoComplete="current-password" minLength={8}
          value={password} onChange={(event) => setPassword(event.target.value)} />
        <Link className={styles.forgot} href={authPageHref("/sifremi-unuttum", callbackUrl)}>
          Şifremi unuttum
        </Link>
        {emailError && <p role="alert">{emailError}</p>}
        <AuthSubmit mode="login" busy={emailBusy} />
      </form>
    </AuthSurface>
  );
}
