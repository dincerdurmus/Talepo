"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * AKILLI EŞLEŞTİRME TETİĞİ (kurucu, 2026-12-03). "Size uygun" sekmesinde
 * uyumu henüz hesaplanmamış talepler varsa bir kez hesaplatır, yazılan uyum
 * olursa sayfayı yeniden çizdirir; sırayı sunucu kurar. Hiçbir şey yazılmadıysa
 * (bağlantı yok ya da model atladı) yeniden denemez; liste kurallı sırada kalır.
 */
export function SmartMatchRefresher({ missingIds }: { missingIds: string[] }) {
  const router = useRouter();
  const [working, setWorking] = useState(missingIds.length > 0);
  const key = missingIds.join(",");

  useEffect(() => {
    if (!key) return;
    let alive = true;
    fetch("/api/smart-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestIds: key.split(",") }),
    })
      .then(async (response) => {
        const value = (await response.json().catch(() => ({}))) as { ok?: boolean; computed?: number };
        if (!alive) return;
        setWorking(false);
        if (response.ok && value.ok && (value.computed ?? 0) > 0) router.refresh();
      })
      .catch(() => {
        if (alive) setWorking(false);
      });
    return () => {
      alive = false;
    };
  }, [key, router]);

  if (!working) return null;
  return (
    <p data-testid="smart-match-working" className="mb-3 flex items-center gap-1.5 text-[12px] text-[#0f1f1d]/55">
      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
      Liste firmanıza göre sıralanıyor
    </p>
  );
}
