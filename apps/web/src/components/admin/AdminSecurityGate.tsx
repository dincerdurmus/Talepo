"use client";

import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";

type Setup = { secret: string; uri: string };

export function AdminSecurityGate({ enabled, allowBypass }: { enabled: boolean; allowBypass: boolean }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (enabled) return;
    const controller = new AbortController();
    async function beginSetup() {
      try {
        const response = await fetch("/api/admin/mfa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "begin" }),
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok || !data.ok || !data.secret || !data.uri) {
          throw new Error(data.message || "Kurulum başlatılamadı.");
        }
        if (!controller.signal.aborted) setSetup({ uri: data.uri, secret: data.secret });
      } catch (error) {
        if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Kurulum başlatılamadı.");
      }
    }
    void beginSetup();
    return () => controller.abort();
  }, [enabled]);

  async function act(action: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, secret: setup?.secret, code }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (response.ok && data.ok) window.location.reload();
      else setMessage(data.message ?? "İşlem başarısız.");
    } catch {
      setMessage("Bağlantı kurulamadı. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-20 max-w-lg rounded-xl border border-border bg-card p-7 text-foreground shadow-2xl">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-300 text-[#241a02]"><ShieldCheck className="h-6 w-6" /></div>
      <h2 className="mt-5 text-2xl font-semibold">Yönetici güvenlik doğrulaması</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {enabled ? "Doğrulama uygulamanızdaki 6 haneli Talepo kodunu girin." : "Telefonunuzdaki doğrulama uygulamasıyla QR kodunu tarayın. Ardından uygulamada görünen 6 haneli kodu girin."}
      </p>
      {!enabled && !setup && (message
        ? <button className="mt-4 underline" onClick={() => window.location.reload()}>Kurulumu yeniden başlat</button>
        : <p className="mt-4 text-sm" role="status">QR kodu hazırlanıyor…</p>)}
      {!enabled && setup && (
        <div className="mt-5">
          <QRCodeSVG value={setup.uri} size={224} level="M" marginSize={4} title="Talepo yönetici doğrulama QR kodu" className="mx-auto h-auto max-w-full" />
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer">QR kodunu tarayamıyorum</summary>
            <p className="mt-2">Doğrulama uygulamanıza bu anahtarı zaman tabanlı olarak ekleyin.</p>
            <code className="mt-2 block break-all">{setup.secret}</code>
          </details>
        </div>
      )}
      {(enabled || setup) && (
        <form onSubmit={(e) => { e.preventDefault(); if (!busy && code.length === 6) void act(enabled ? "verify" : "enable"); }}>
          <label className="mt-5 flex items-center gap-2 rounded-2xl border border-border bg-muted px-4">
            <KeyRound className="h-5 w-5 text-muted-foreground" />
            <span className="sr-only">6 haneli doğrulama kodu</span>
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" autoComplete="one-time-code" inputMode="numeric" className="w-full bg-transparent py-4 text-center text-xl tracking-[.35em] outline-none" />
          </label>
          <button disabled={busy || code.length !== 6} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 font-bold text-primary-foreground disabled:opacity-50">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}Doğrula ve devam et
          </button>
        </form>
      )}
      {allowBypass ? <><div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[.14em] text-muted-foreground"><span className="h-px flex-1 bg-card" />Local geliştirme<span className="h-px flex-1 bg-card" /></div><button disabled={busy} onClick={() => void act("bypass")} className="w-full rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50">Şimdilik bypass et</button><p className="mt-2 text-center text-[11px] text-muted-foreground">Yalnızca localhost için; production ortamında gösterilmez.</p></> : null}
      {message ? <p className="mt-3 text-sm text-red-700">{message}</p> : null}
    </div>
  );
}
