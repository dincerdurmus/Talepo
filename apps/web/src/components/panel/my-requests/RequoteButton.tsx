"use client";

import { useState, useTransition } from "react";
import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

export function RequoteButton({ name, invite }: { name: string; invite: () => Promise<boolean> }) {
  const [busy, start] = useTransition();
  const [message, setMessage] = useState("");
  const canWrite = useCompanyCanWrite();
  if (!canWrite) return null;
  function send() {
    if (busy || !window.confirm(name + " firmasını yeni teklif vermeye davet etmek istiyor musunuz?")) return;
    start(async () => {
      try {
        setMessage(await invite() ? "Davet gönderildi." : "Davet artık uygun değil. Sayfayı yenileyin.");
      } catch {
        setMessage("İşlem tamamlanamadı. Bir süre sonra tekrar deneyin.");
      }
    });
  }
  return (
    <div className="my-2 flex flex-wrap items-center gap-2">
      <button type="button" className="min-h-11 rounded-xl border border-teal-800 px-3 font-medium" onClick={send} disabled={busy}>
        {name} · {busy ? "Gönderiliyor…" : "Davet et"}
      </button>
      {message && <span role="status">{message}</span>}
    </div>
  );
}
