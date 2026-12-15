"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft, ArrowRight, Building2, ChevronDown, FileText, LockKeyhole, Mail, Phone,
  ShieldCheck, UserRound,
} from "lucide-react";
import { signIn } from "next-auth/react";
import { authPageHref } from "@/lib/auth/return-path";
import { PasswordInput } from "./PasswordInput";
import { useSocialProviders } from "./useSocialProviders";
import styles from "./AuthSurface.module.css";

type Mode = "login" | "register";

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="25" height="25" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.98.66-2.23 1.05-3.72 1.05-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/>
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.49 12c0-.73.13-1.44.35-2.1V7.06H2.18a11.02 11.02 0 0 0 0 9.88l3.66-2.84Z"/>
      <path fill="#EA4335" d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.82 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"/>
    </svg>
  );
}

const fields = {
  name: ["Ad soyad", UserRound],
  phone: ["Telefon", Phone],
  email: ["E-posta adresi", Mail],
  password: ["Şifre", LockKeyhole],
  confirmPassword: ["Şifre tekrarı", LockKeyhole],
} as const;

export function AuthField({
  name, ...props
}: Omit<ComponentProps<"input">, "name" | "id" | "ref"> & { name: keyof typeof fields }) {
  const [label, Icon] = fields[name];
  const input = { id: name, name, required: true, placeholder: label, ...props };
  return (
    <div className={styles.field}>
      <label htmlFor={name} className="sr-only">{label}</label>
      <Icon aria-hidden="true" strokeWidth={1.7} />
      {name === "password" || name === "confirmPassword"
        ? <PasswordInput {...input} wrapClassName={styles.secret} />
        : <input {...input} />}
    </div>
  );
}

export function AuthSubmit({ mode, busy }: { mode: Mode; busy: boolean }) {
  const login = mode === "login";
  const message = login ? "Giriş yapılıyor…" : "Hesap oluşturuluyor…";
  return (
    <button className={styles.submit} type="submit" disabled={busy} aria-busy={busy}
      aria-label={login && !busy ? "E-posta ile giriş yap" : undefined}>
      {busy ? message : login ? "Giriş yap" : "Hesap oluştur"}
      {!busy && <ArrowRight aria-hidden="true" size={22} strokeWidth={2.2} />}
    </button>
  );
}

export function TermsLink({ children }: { children: ReactNode }) {
  return (
    <Link href="/kullanim-kosullari" target="_blank" rel="noopener noreferrer">
      {children}<span className="sr-only"> (yeni sekmede açılır)</span>
    </Link>
  );
}

function AuthFooter({ mode }: { mode: Mode }) {
  return (
    <footer className={styles.footer}>
      <nav className={styles.documents} aria-label="Yasal belgeler">
        <TermsLink>
          <FileText aria-hidden="true" />Kullanım koşulları
        </TermsLink>
        <Link href="/gizlilik-politikasi" target="_blank" rel="noopener noreferrer"
          title="KVKK Aydınlatma Metni" aria-label="KVKK metni (yeni sekmede açılır)">
          <ShieldCheck aria-hidden="true" />KVKK metni
        </Link>
      </nav>
      {mode === "register" && (
        <details className={styles.company}>
          <summary>
            <Building2 aria-hidden="true" />Firma üyeliği hakkında<ChevronDown aria-hidden="true" />
          </summary>
          <p>Mevcut bir firmaya davetle katılabilirsiniz. Kendi firmanızı oluşturmak için Profesyonel üyelik gerekir.</p>
        </details>
      )}
    </footer>
  );
}

function Frame({ mode, children }: { mode: Mode; children: ReactNode }) {
  return (
    <main className={styles.page} data-mode={mode}>
      <Link className={styles.back} href="/" aria-label="Ana sayfa">
        <ArrowLeft aria-hidden="true" size={23} />
        <span>Ana sayfa</span>
      </Link>
      <section className={styles.column} aria-labelledby="auth-title">
        <Link className={styles.brand} href="/" aria-label="Talepo ana sayfa">tale<span>po</span></Link>
        <h1 id="auth-title">{mode === "login" ? "Giriş yapın" : "Hesap oluşturun"}</h1>
        {children}
      </section>
    </main>
  );
}

export function AuthLoading({ mode }: { mode: Mode }) {
  return (
    <Frame mode={mode}>
      <div className={styles.loading} role="status">Yükleniyor…</div>
    </Frame>
  );
}

export function AuthSurface({
  mode, callbackUrl, busy, notice, children,
}: {
  mode: Mode;
  callbackUrl: string;
  busy: boolean;
  notice?: ReactNode;
  children: ReactNode;
}) {
  const login = mode === "login";
  const social = useSocialProviders();
  const googleOnly = social.google && !social.facebook && !social.twitter;
  const [provider, setProvider] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function connect(id: "google" | "facebook" | "twitter") {
    if (busy || provider) return;
    setProvider(id);
    setFailed(false);
    try {
      await signIn(id, { callbackUrl });
    } catch {
      setFailed(true);
    } finally {
      setProvider(null);
    }
  }

  return (
    <Frame mode={mode}>
      {callbackUrl === "/talep" && (
        <p className={styles.resume}>
          {login ? "Giriş yaptıktan" : "Kayıt olduktan"} sonra talebinize kaldığınız yerden devam edebilirsiniz.
        </p>
      )}
      {notice}
      {social.loading && <div aria-hidden="true" className={styles.placeholder} />}
      {social.hasSocial && (
        <>
          <div className={styles.providers}>
            {social.google && (
              <button type="button" disabled={busy || !!provider} onClick={() => connect("google")}>
                <GoogleMark />Google ile devam et
              </button>
            )}
            {social.facebook && (
              <button type="button" disabled={busy || !!provider} onClick={() => connect("facebook")}>
                Facebook ile devam et
              </button>
            )}
            {social.twitter && (
              <button type="button" disabled={busy || !!provider} onClick={() => connect("twitter")}>
                X ile devam et
              </button>
            )}
          </div>
          <p className={styles.socialNote}>
            {googleOnly ? "Google ile" : "Sosyal hesabınızla"} yeni hesap açtığınızda{" "}
            <TermsLink>kullanım koşullarını</TermsLink> kabul edersiniz.
          </p>
          {failed && <p role="alert">Bağlantı kurulamadı. Tekrar deneyin veya e-posta ile devam edin.</p>}
          <div className={styles.divider}>veya</div>
        </>
      )}
      {children}
      <p className={styles.switchMode}>
        {login ? "Hesabınız yok mu?" : "Zaten hesabınız var mı?"}{" "}
        <Link href={authPageHref(login ? "/kayit" : "/giris", callbackUrl)}>
          {login ? "Kayıt olun" : "Giriş yapın"}
        </Link>
      </p>
      <AuthFooter mode={mode} />
    </Frame>
  );
}
