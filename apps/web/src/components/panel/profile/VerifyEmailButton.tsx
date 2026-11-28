"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Doğrulanmamış e-posta için "bağlantı gönder" düğmesi (2026-11-28).
 * Sunucunun döndürdüğü mesajı olduğu gibi gösterir; e-posta sağlayıcısı
 * bağlı değilse kullanıcı bunu açık bir cümleyle görür.
 */
export function VerifyEmailButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function send() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    try {
      const response = await fetch("/api/auth/email/send", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      setFailed(!response.ok || data.ok === false);
      setMessage(data.message ?? (response.ok ? "Doğrulama bağlantısı gönderildi." : "Doğrulama e-postası gönderilemedi."));
    } catch {
      setFailed(true);
      setMessage("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={send}
        disabled={busy}
        data-testid="verify-email-send"
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-teal-950/[0.12] bg-white px-4 text-sm font-medium text-teal-950 transition hover:bg-teal-50 disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        Doğrulama bağlantısı gönder
      </button>
      {message ? (
        <p role="status" className={`mt-2 text-sm ${failed ? "text-rose-700" : "text-teal-800"}`}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
