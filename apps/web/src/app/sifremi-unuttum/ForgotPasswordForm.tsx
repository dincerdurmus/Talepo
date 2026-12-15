"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowLeft, CircleCheck, LockKeyhole } from "lucide-react";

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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-16">
      {available && !sent && (
        <Link
          href={loginHref}
          className="mb-5 inline-flex min-h-11 w-fit items-center gap-2 text-sm text-[#0f1f1d]/60 transition hover:text-[#0f1f1d]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Girişe dön
        </Link>
      )}

      {!available ? (
        <section className="rounded-3xl border border-teal-950/10 bg-white p-7 text-[#0f1f1d] shadow-sm">
          <LockKeyhole aria-hidden className="size-7 text-teal-700" />
          <h1 className="mt-4 text-xl font-semibold">Şifre yenileme şu anda kapalı</h1>
          <p className="mt-3 text-sm leading-6">Şu anda sıfırlama e-postası gönderemiyoruz. Daha sonra tekrar deneyin.</p>
          <p className="mt-3 text-sm leading-6">Sosyal hesapla kaydolduysanız giriş ekranında aynı hesabı kullanabilirsiniz.</p>
          <Link className="mt-6 flex min-h-12 items-center justify-center rounded-2xl bg-teal-950 px-4 text-sm font-semibold text-white" href={loginHref}>Giriş seçeneklerine dön</Link>
          {support && <a className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold text-teal-800 underline" href={"mailto:" + support}>Destek ekibine yaz</a>}
        </section>
      ) : sent ? (
        <div className="rounded-[24px] border border-[#0f1f1d]/8 bg-white p-7 shadow-[0_12px_35px_rgba(0,0,0,0.035)]">
          <CircleCheck className="h-8 w-8 text-teal-600" aria-hidden />
          <h1 aria-live="polite" className="mt-4 text-xl font-semibold text-[#0f1f1d]">
            E-postanızı kontrol edin
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#0f1f1d]/65">
            Bu adresle bir şifre oluşturduysanız gelen kutunuza ve spam klasörüne bakın. Sıfırlama bağlantısı bir saat geçerlidir.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#0f1f1d]/75">
            Sosyal hesapla kaydolduysanız giriş ekranında aynı hesabı kullanın.
          </p>
          <Link
            href={loginHref}
            className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[#0f1f1d] text-sm font-medium text-white transition hover:bg-[#0f1f1d]/90"
          >
            Giriş ekranına dön
          </Link>
          <button type="button" className="mt-2 min-h-11 w-full text-sm font-semibold text-teal-800 hover:underline"
            onClick={() => { setSent(false); setError(null); }}>
            E-posta adresini düzelt
          </button>
        </div>
      ) : (
        <div className="rounded-[24px] border border-[#0f1f1d]/8 bg-white p-7 shadow-[0_12px_35px_rgba(0,0,0,0.035)]">
          <LockKeyhole className="h-8 w-8 text-teal-600" aria-hidden />
          <h1 className="mt-4 text-xl font-semibold text-[#0f1f1d]">
            Şifrenizi mi unuttunuz?
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#0f1f1d]/65">
            Şifrenizi yenilemek için hesabınızın e-posta adresini yazın.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3">
            <label htmlFor="email" className="block text-sm font-medium text-[#294c46]">
              E-posta
            </label>
            <div className="rounded-[20px] border border-[#0f1f1d]/8 bg-white p-2 transition focus-within:border-teal-600/35">
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="E-posta adresiniz"
                className="h-12 w-full rounded-2xl bg-transparent px-3 text-base outline-none placeholder:text-[#0f1f1d]/60"
              />
            </div>
            {error && <p role="alert" className="text-sm text-[#8b352b]">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[#0f1f1d] text-sm font-medium text-white transition hover:bg-[#0f1f1d]/90 disabled:opacity-60"
            >
              {loading ? "Gönderiliyor…" : "Sıfırlama bağlantısı gönder"}
            </button>
          </form>

          <p className="mt-5 text-xs leading-relaxed text-[#0f1f1d]/70">
            Sosyal hesapla kaydolduysanız giriş ekranında aynı hesabı kullanın.
          </p>
        </div>
      )}
    </main>
  );
}
