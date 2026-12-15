"use client";

import { useState } from "react";
import { DECLINE_REASONS, type DeclineReason } from "@/lib/request/decline-reasons";

export function DeclineFeedback({ requestId, companyId, initialReason }: {
  requestId: string;
  companyId: string;
  initialReason: DeclineReason | null;
}) {
  const [reason, setReason] = useState(initialReason);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: DeclineReason | null) {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const response = await fetch("/api/requests/" + encodeURIComponent(requestId) + "/decline", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-talepo-workspace": companyId },
        body: JSON.stringify({ reason: next, previous: reason }),
      });
      if (response.status !== 204) {
        setError(response.status === 429 ? "Bir dakika sonra tekrar deneyin."
          : "Yanıt kaydedilemedi. Sayfayı yenileyip tekrar deneyin.");
        return;
      }
      setReason(next);
      setOpen(false);
    } catch {
      setError("Bağlantı kurulamadı. Lütfen tekrar deneyin.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-2 text-sm text-teal-950">
      <div className="flex flex-wrap items-center gap-x-4">
        <span role="status">{reason && "Firmanızın yanıtı · " + DECLINE_REASONS[reason]}</span>
        <button type="button" className="min-h-11 font-semibold text-teal-800 hover:underline"
          disabled={saving} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Kapat" : reason ? "Değiştir" : "Bu talebe teklif vermeyeceğim"}
        </button>
        {reason && <button type="button" className="min-h-11 underline" disabled={saving}
          onClick={() => void save(null)}>Yanıtı geri al</button>}
      </div>
      {open && (
        <fieldset disabled={saving} className="rounded-2xl border border-teal-900/10 bg-white px-4 pb-4">
          <legend className="px-1 font-semibold">Firmanız neden teklif vermiyor?</legend>
          <p className="mt-2 text-xs leading-5 text-teal-950/75">
            Yanıt isteğe bağlıdır. Alıcı yalnızca toplu geri bildirim görür.
            Daha sonra yanıtı geri alabilir veya teklif verebilirsiniz.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(Object.keys(DECLINE_REASONS) as DeclineReason[]).map((code) => (
              <button type="button" key={code} aria-pressed={code === reason}
                className="min-h-11 rounded-xl border border-teal-900/15 px-3 text-left hover:bg-teal-50 aria-pressed:bg-teal-100 disabled:opacity-60"
                onClick={() => void save(code)}>{DECLINE_REASONS[code]}</button>
            ))}
          </div>
        </fieldset>
      )}
      {saving && <p role="status">Yanıt kaydediliyor…</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </div>
  );
}
