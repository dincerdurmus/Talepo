"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, Lock, WandSparkles } from "lucide-react";

export type CompanySetupSuggestion = {
  categories: Array<{ slug: string; name: string }>;
  keywords: string[];
};

/**
 * "TANITIMDAN ÖNER" (kurucu, 2026-12-03). Firma sahibi düğmeye basınca yapay
 * zekâ firmanın KAYDEDİLMİŞ tanıtımını okur, hizmet kategorilerini ve takip
 * kelimelerini önerir. Bu bileşen hiçbir şey kaydetmez: öneriyi forma verir,
 * firma görüp değiştirir, kaydet'e basınca geçerli olur. Pro olmayan firma
 * kilitli tanıtımı görür ve uca gidilmez.
 */
export function CompanySetupAi({
  enabled,
  onSuggestion,
  source = "company",
}: {
  enabled: boolean;
  onSuggestion: (suggestion: CompanySetupSuggestion) => void;
  /** "personal": firması olmayan hesapta öneri profildeki Hakkımda metninden çıkar. */
  source?: "company" | "personal";
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (!enabled) {
    return (
      <div
        data-testid="company-setup-ai-locked"
        className="flex items-center gap-2.5 rounded-[14px] border border-teal-900/[0.07] bg-[#f7faf9]/80 px-3 py-2.5"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-teal-900/8 bg-white text-teal-800/55">
          <WandSparkles className="h-3.5 w-3.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[#0f1f1d]/75">Tanıtımdan kurulum</p>
          <p className="text-[11px] text-[#0f1f1d]/45">Tanıtımınızdan kategori ve takip kelimesi önerir. Profesyonel üyelikte.</p>
        </div>
        <Link
          href="/panel/plan"
          className="inline-flex items-center gap-1 rounded-full border border-teal-900/10 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-900/70"
        >
          <Lock className="h-3 w-3" aria-hidden />
          Profesyonel
        </Link>
      </div>
    );
  }

  async function suggest() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const response = await fetch("/api/company-setup", { method: "POST" });
      const value = (await response.json().catch(() => ({}))) as Partial<CompanySetupSuggestion> & {
        ok?: boolean;
        remaining?: number;
        message?: string;
      };
      if (!response.ok || !value.ok) {
        setNote(value.message ?? "Öneri şu an hazırlanamadı. Kategorileri elle seçebilirsiniz.");
        return;
      }
      onSuggestion({ categories: value.categories ?? [], keywords: value.keywords ?? [] });
      const left = typeof value.remaining === "number" ? ` Kalan Maira kredisi: ${value.remaining}.` : "";
      setNote(`Öneriler işaretlendi; kontrol edip kaydedin.${left}`);
    } catch {
      setNote("Öneri şu an hazırlanamadı. Kategorileri elle seçebilirsiniz.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="company-setup-ai" className="rounded-[14px] border border-teal-900/[0.08] bg-[#f7faf9] px-3 py-2.5">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-teal-900/8 bg-white text-teal-800">
          <WandSparkles className="h-3.5 w-3.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-[#0f1f1d]">Tanıtımdan kurulum</p>
          <p className="text-[11px] text-[#0f1f1d]/55">
            {source === "personal" ? "Kayıtlı Hakkımda metninizi okur" : "Kayıtlı tanıtımınızı okur"}; kategori ve takip kelimesi önerir. Siz kaydedince geçerli olur.
          </p>
        </div>
        <button
          type="button"
          data-testid="company-setup-ai-suggest"
          onClick={() => void suggest()}
          disabled={busy}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#0f766e] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <WandSparkles className="h-3.5 w-3.5" aria-hidden />}
          {busy ? "Okunuyor" : "Tanıtımdan öner · 5 kredi"}
        </button>
      </div>
      {note ? (
        <p role="status" data-testid="company-setup-ai-note" className="mt-1.5 text-[12px] text-[#0f1f1d]/70">{note}</p>
      ) : null}
    </div>
  );
}
