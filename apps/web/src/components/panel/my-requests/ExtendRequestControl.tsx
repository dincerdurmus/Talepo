"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

/** Yayın süresini uzatma düğmesi (kurucu, 2026-12-02: 30 gün, uzatılabilir). */
export function ExtendRequestControl({ requestId, expired = false }: { requestId: string; expired?: boolean }) {
  const canWrite = useCompanyCanWrite();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!canWrite) return null;

  async function onExtend() {
    if (loading) return;
    setLoading(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/requests/${requestId}/extend`, { method: "POST" });
      const result = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !result.ok) throw new Error(result.message || "Süre uzatılamadı.");
      setMessage(result.message || "Talebinizin süresi uzatıldı.");
      router.refresh();
    } catch (extendError) {
      setMessage(extendError instanceof Error ? extendError.message : "Süre uzatılırken bir hata oluştu.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-1">
      <button
        type="button"
        data-testid="my-request-extend"
        onClick={onExtend}
        disabled={loading}
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#0f766e]/30 px-4 text-sm font-semibold text-[#0f766e] disabled:opacity-60"
      >
        {loading ? "Uzatılıyor…" : expired ? "1 ay yeniden yayımla" : "Süreyi 1 ay uzat"}
      </button>
      {message ? (
        <p role="status" className="text-[12px] text-[#0f1f1d]/60">
          {message}
        </p>
      ) : null}
    </div>
  );
}
