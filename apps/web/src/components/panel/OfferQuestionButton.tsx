"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LoaderCircle, MessageCircleQuestion } from "lucide-react";

/**
 * Kabulden önce soru-cevap düğmesi (2026-11-28). Bekleyen teklif kartında
 * durur. Hak sunucuda sorulur: teklifi veren taraf Profesyonel değilse sunucu
 * bunu açık bir cümleyle söyler ve o cümle burada gösterilir.
 */
export function OfferQuestionButton({ offerId }: { offerId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function open() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/offers/${encodeURIComponent(offerId)}/conversation`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        redirectTo?: string;
      };
      if (!response.ok || !data.ok || !data.redirectTo) {
        setMessage(data.message ?? "Soru-cevap açılamadı.");
        return;
      }
      router.push(data.redirectTo);
    } catch {
      setMessage("Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        data-testid="offer-question-open"
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-teal-950/[0.12] bg-white px-3 text-sm font-medium text-teal-950 transition hover:bg-teal-50 disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <MessageCircleQuestion className="h-4 w-4" aria-hidden />
        )}
        Soru sor
      </button>
      {message ? (
        <p role="status" className="mt-2 text-sm text-teal-950/70">
          {message}
        </p>
      ) : null}
    </div>
  );
}
