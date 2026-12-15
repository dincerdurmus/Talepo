"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { ReviewHoldQueue } from "@/components/admin/ReviewHoldQueue";

type Loaded = {
  items: Parameters<typeof ReviewHoldQueue>[0]["items"];
  canEnforce: boolean;
};

/**
 * İNCELEMEDEKİ TALEPLER SEKMESİ (kurucu, 2026-12-02: "admin paneline
 * incelemeye gelen talepler sekmesini açmayı unutma, görüp karar verelim").
 *
 * Kuyruk ve karar yolu yeni değildi: `ReviewHoldQueue` operasyon merkezinin
 * moderasyon sekmesinin içinde duruyordu ve ancak o sekme açılınca
 * görünüyordu. Bu sekme aynı kuyruğu aynı uçtan (`/api/admin/moderation`)
 * okur ve aynı karar yolunu (onayla / reddet) kullanır; ikinci bir karar
 * mantığı kurulmaz.
 */
export function AdminReviewCenter({ canManage, requestId }: { canManage: boolean; requestId?: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/moderation?queue=review", { cache: "no-store" })
      .then(async (response) => {
        const value = await response.json().catch(() => ({}));
        if (!response.ok || !Array.isArray(value.items) || value.ok === false) throw new Error(value.message ?? "Kuyruk okunamadı. Sayfayı yenileyin.");
        return value as { items?: Loaded["items"]; canEnforce?: boolean };
      })
      .then((value) => {
        if (cancelled) return;
        setError(null);
        setLoaded({ items: value.items ?? [], canEnforce: value.canEnforce === true });
      })
      .catch((failure: unknown) => {
        if (cancelled) return;
        setError(failure instanceof Error ? failure.message : "Kuyruk okunamadı. Sayfayı yenileyin.");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const onUpdated = useCallback(() => setReloadKey((current) => current + 1), []);

  if (error) {
    return <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{error} <button type="button" className="underline" onClick={onUpdated}>Tekrar dene</button></p>;
  }
  if (!loaded) {
    return <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  }
  return <ReviewHoldQueue key={requestId} requestId={requestId} items={loaded.items} canDecide={canManage && loaded.canEnforce} onUpdated={onUpdated} />;
}
