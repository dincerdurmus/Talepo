"use client";

import { MAIRA_COSTS } from "@/lib/maira/credits";
import { useState } from "react";
import { Loader2, WandSparkles } from "lucide-react";

/**
 * "TASLAK YAZ" DÜĞMESİ (kurucu, 2026-12-03). Firma düğmeye basınca yapay
 * zekâ talebi okur ve teklif metnini yazar: talebe madde madde cevap ve
 * eksik olanı soran en fazla iki soru; fiyat yazmaz. Metin kutuya düşer ve
 * düzenlenebilir; teklif firmanın onayı olmadan gönderilmez. İlk deneme sonrası kredi kullanılır.
 */
export function OfferDraftAiButton({
  requestId,
  enabled,
  hasText,
  onDraft,
}: {
  requestId: string;
  enabled: boolean;
  hasText: boolean;
  onDraft: (draft: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function write() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const response = await fetch("/api/offer-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const value = (await response.json().catch(() => ({}))) as { ok?: boolean; draft?: string; trial?: boolean; remaining?: number; message?: string };
      if (!response.ok || !value.ok || !value.draft) {
        setNote(value.message ?? "Taslak şu an yazılamadı. Teklifinizi elle yazabilirsiniz.");
        return;
      }
      onDraft(value.draft);
      setNote(value.trial ? "Ücretsiz taslağınız hazır. Düzenleyip gönderebilirsiniz." : typeof value.remaining === "number" ? `Taslak yazıldı; düzenleyip gönderebilirsiniz. Kalan Maira kredisi: ${value.remaining}.` : "Taslak yazıldı; düzenleyip gönderebilirsiniz.");
    } catch {
      setNote("Taslak şu an yazılamadı. Teklifinizi elle yazabilirsiniz.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="offer-draft-ai" className="rounded-[12px] border border-teal-900/[0.08] bg-[#f7faf9] px-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-teal-900/8 bg-white text-teal-800">
          <WandSparkles className="h-3.5 w-3.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[#0f1f1d]">Teklif taslağı</p>
          <p className="text-[11px] text-[#0f1f1d]/55">Talebe madde madde cevap ve eksik olanı soran kısa bir metin. Fiyatı siz girersiniz. {!enabled && "İlk deneme ücretsiz. "}{MAIRA_COSTS.offer_draft} kredi.</p>
        </div>
        <button
          type="button"
          data-testid="offer-draft-ai-write"
          onClick={() => void write()}
          disabled={busy}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#0f766e] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <WandSparkles className="h-3.5 w-3.5" aria-hidden />}
          {busy ? "Yazılıyor" : hasText ? "Yeniden yaz" : "Taslak yaz"}
        </button>
      </div>
      {hasText && !busy ? (
        <p className="mt-1.5 text-[11px] text-[#0f1f1d]/50">Yeniden yazarsanız kutudaki metnin yerine geçer.</p>
      ) : null}
      {note ? (
        <p role="status" data-testid="offer-draft-ai-note" className="mt-1.5 text-[12px] text-[#0f1f1d]/70">{note}</p>
      ) : null}
    </div>
  );
}
