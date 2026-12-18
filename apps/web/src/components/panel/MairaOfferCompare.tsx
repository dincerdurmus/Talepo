"use client";

import { useRef, useState } from "react";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import type { IncomingOfferCardData } from "./IncomingOfferCard";

const cost = MAIRA_COSTS.offer_compare;
type Report = { summary: string; risks: string[]; question: string };

export function MairaOfferCompare({ requestId, cards, displayed }: {
  requestId: string;
  cards: IncomingOfferCardData[];
  displayed: string[];
}) {
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ report: Report; remaining: number } | null>(null);
  const submitting = useRef(false);
  const attempts = useRef(new Map<string, string>());
  const choices = chosen ?? [];
  const selected = choices.map(id => cards.find(c => c.id === id));
  const eligible = choices.length >= 2 && choices.length <= 4 && selected.every(card =>
    card && ["SUBMITTED", "VIEWED"].includes(card.status) && card.currency === selected[0]?.currency);
  const label = (card: IncomingOfferCardData) =>
    (card.companyName || card.submittedByName || "Satıcı") + " · " + formatOfferMoney(card.amount, card.currency);

  function open() {
    // The free table shows two offers on mobile and up to three on desktop.
    setChosen(displayed.slice(0, window.matchMedia("(max-width: 900px)").matches ? 2 : 3));
    setError("");
  }

  async function submit() {
    if (!eligible || submitting.current || result) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      // Reuse the same operation on transport errors, including a page reload.
      const key = "maira:offer-compare:" + JSON.stringify([requestId, ...choices]);
      let id = attempts.current.get(key);
      if (!id) {
        try { id = sessionStorage.getItem(key) || undefined; } catch { /* Private browser. */ }
        id ??= crypto.randomUUID();
        attempts.current.set(key, id);
        try { sessionStorage.setItem(key, id); } catch { /* In-memory retry still available. */ }
      }
      const response = await fetch("/api/maira/offer-compare", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, requestId, offerIds: choices, maxCost: cost }),
      });
      const data = await response.json();
      if (!response.ok || !data.report) {
        setError(data.message || "Karşılaştırma hazırlanamadı. Yeniden deneyebilirsiniz.");
        return;
      }
      setResult({ report: data.report, remaining: data.remaining });
      attempts.current.delete(key);
      try { sessionStorage.removeItem(key); } catch { /* No persistent storage. */ }
    } catch {
      setError("Sonuç alınamadı. Aynı seçimle yeniden deneyebilirsiniz.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <section aria-label="Maira teklif analizi" data-testid="maira-offer-compare" className="my-3 text-sm">
    {!chosen ? <button type="button" className="min-h-11 rounded-full border border-[#9fcac0] px-4 py-2 text-[#006c5d]"
      onClick={open}>Maira ile detaylı karşılaştır · {cost} kredi</button> :
      <div className="space-y-3 rounded-2xl border border-[#cde1da] bg-[#f5faf8] p-4">
        {result ? <div role="status" data-testid="maira-offer-report" className="space-y-2">
          <h3 className="font-semibold">Maira’nın değerlendirmesi</h3>
          {selected.map((card, index) => <p key={choices[index]}>{'ABCD'[index]} · {card ? label(card) : "Teklif artık görünmüyor"}</p>)}
          <p>{result.report.summary}</p>
          {result.report.risks.length > 0 && <ul className="list-disc space-y-1 pl-5">
            {result.report.risks.map((risk, i) => <li key={i}>{risk}</li>)}
          </ul>}
          <p className="font-medium">Satıcıya sorabileceğiniz soru</p>
          <p>{result.report.question}</p>
          <p className="text-[#496560]">Kalan {result.remaining} kredi. Satıcılara mesaj gönderilmedi.</p>
        </div> : <>
          <p>Maira, seçtiğiniz tekliflerde ek masrafları ve eksik koşulları inceler. Onayınızla bir kez {cost} kredi kullanılır. Satıcılara mesaj gönderilmez.</p>
          <fieldset disabled={busy}>
            <legend className="font-medium">Aynı para biriminde 2–4 teklif seçin</legend>
            <div className="max-h-56 overflow-y-auto">
              {cards.map(card => {
                const index = choices.indexOf(card.id);
                return <label key={card.id} className="flex min-h-11 items-center gap-2 border-b border-[#dce8e3] py-1">
                  <input type="checkbox" className="size-4 shrink-0 accent-[#007869]" checked={index >= 0}
                    disabled={index < 0 && choices.length >= 4}
                    onChange={() => {
                      setError("");
                      setChosen(index < 0 ? [...choices, card.id] : choices.filter(id => id !== card.id));
                    }} />
                  <span>{index >= 0 && <b>{'ABCD'[index]} · </b>}{label(card)}</span>
                </label>;
              })}
            </div>
          </fieldset>
          {!eligible && <p role="status">Aynı para biriminde en az iki geçerli teklif seçin.</p>}
          {error && <p role="alert" className="text-[#8a401e]">{error}</p>}
        </>}
        <div className="flex flex-wrap items-center gap-2">
          {!result && <button type="button" disabled={!eligible || busy} onClick={submit}
            className="min-h-11 rounded-full bg-[#006c5d] px-4 py-2 text-white disabled:opacity-50">
            {busy ? "Karşılaştırılıyor…" : "Onayla ve " + cost + " kredi kullan"}
          </button>}
          <button type="button" disabled={busy} className="min-h-11 px-2 text-[#006c5d]" onClick={() => {
            setChosen(null); setResult(null); setError("");
          }}>{result ? "Kapat" : "Vazgeç"}</button>
        </div>
      </div>}
  </section>;
}
