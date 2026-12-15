"use client";

import { useState, type FormEvent } from "react";

export function CompanyWorkspacePicker({
  companies,
  destination,
}: {
  companies: { id: string; name: string }[];
  destination: "/panel/firma" | "/panel/ekip" | "/panel/envanter";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function selectWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const companyId = new FormData(event.currentTarget).get("companyId");
    if (!companyId || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/membership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set-company-context", companyId }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (response.ok && data.ok) {
        // Re-read the workspace cookie for the entire panel, including the layout.
        window.location.assign(destination);
        return;
      }
      setError(data.message || "Firma hesabına geçilemedi.");
    } catch {
      setError("Firma hesabına geçilemedi. Bağlantınızı kontrol edip tekrar deneyin.");
    }
    setBusy(false);
  }

  if (!companies.length) return null;

  return (
    <form onSubmit={selectWorkspace} className="mb-5 rounded-2xl border border-teal-800/15 bg-white p-5">
      <h2 className="font-semibold text-teal-950">Mevcut firmanızla devam edin</h2>
      <p className="mt-1 text-sm text-[#4b635f]">
        Şu anda kişisel hesabınızdasınız. Seçtiğiniz firma tüm panelde etkinleşir.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-0 grow basis-56 text-sm font-medium text-teal-950">
          Firma
          <select name="companyId" required disabled={busy}
            className="mt-1 block min-h-11 w-full rounded-xl border border-teal-900/20 bg-white px-3 text-base">
            {companies.map((company) => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy}
          className="min-h-11 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Geçiliyor…" : "Firma hesabına geç"}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
