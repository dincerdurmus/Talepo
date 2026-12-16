"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useCompanyCanWrite } from "./CompanyWriteScope";
import { CANCELLATION_REASONS, type CancellationAction, type CancellationProposal } from "@/lib/offer/deal-cancellation";

export function DealCancellation({ proposal, role, dealId }: {
  proposal: CancellationProposal | null;
  role: "buyer" | "supplier";
  dealId: string;
}) {
  const router = useRouter();
  const canWrite = useCompanyCanWrite();
  const [reason, setReason] = useState("");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState("");
  const own = proposal && (proposal.side === "BUYER") === (role === "buyer");
  function respond(response: CancellationAction) {
    if (!canWrite || busy) return;
    if (response === "APPROVE_CANCEL" &&
      !window.confirm("İptali onayladığınızda bu talep ve yazışma kapanacak. Onaylıyor musunuz?")) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await fetch("/api/deal-outcomes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dealOutcomeId: dealId, response, reason, proposalId: proposal?.id }),
        });
        if (!result.ok) setError((await result.json()).message || "İşlem gerçekleştirilemedi.");
        router.refresh();
      } catch {
        setError("Bağlantı kurulamadı. Yenileyip tekrar deneyin.");
      }
    });
  }
  if (!canWrite) return null;
  const button = "min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium disabled:opacity-50";
  return (
    <div className="mt-2 text-sm leading-6 text-slate-800">
      {proposal ? (
        <div className="rounded-xl bg-amber-50 p-3">
          <p className="font-medium">{proposal.summary}</p>
          <p>İptal isteği beklerken iş tamamlanamaz. İtiraz edilirse anlaşma devam eder.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {own ? (
              <button type="button" className={button} disabled={busy} onClick={() => respond("WITHDRAW_CANCEL")}>İsteği geri çek</button>
            ) : <>
              <button type="button" className={button} disabled={busy} onClick={() => respond("OBJECT_CANCEL")}>İtiraz et</button>
              <button type="button" className={button + " text-red-800"} disabled={busy} onClick={() => respond("APPROVE_CANCEL")}>İptali onayla</button>
            </>}
          </div>
        </div>
      ) : (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 font-medium">Karşılıklı iptal öner</summary>
          <p>Seçtiğiniz neden karşı tarafa iletilir. Yalnız iki taraf da onayladığında talep kapanır.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <select className="min-h-11 max-w-full rounded-xl border border-slate-300 bg-white px-2" aria-label="İptal nedeni" value={reason} onChange={event => setReason(event.target.value)}>
              <option value="">İptal nedeni seçin</option>
              {CANCELLATION_REASONS.map(item => <option key={item}>{item}</option>)}
            </select>
            <button type="button" className={button} disabled={busy || !reason} onClick={() => respond("REQUEST_CANCEL")}>İptal isteği gönder</button>
          </div>
        </details>
      )}
      {error && <p role="alert" className="mt-2 text-red-800">{error}</p>}
    </div>
  );
}
