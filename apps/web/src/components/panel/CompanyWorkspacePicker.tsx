"use client";

import { useState, type FormEvent } from "react";
import { toolAction, toolCard, toolField, toolText, toolTitle } from "./WorkspaceTools";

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
    <form onSubmit={selectWorkspace} className={toolCard}>
      <h2 className={toolTitle}>Mevcut firmanızla devam edin</h2>
      <p className={`mt-2 ${toolText}`}>
        Kişisel hesabınızdasınız. Seçtiğiniz firma tüm panelde etkinleşir.
      </p>
      <label className="mt-4 block text-sm text-[#355d55]">
        Firma
        <select
          name="companyId"
          required
          disabled={busy}
          className={`mt-1.5 ${toolField}`}
        >
          {companies.map((company) => (
            <option key={company.id} value={company.id}>{company.name}</option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={busy} className={`mt-4 w-full ${toolAction}`}>
        {busy ? "Geçiliyor…" : "Firma hesabına geç"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
