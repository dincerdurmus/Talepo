"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, Lock } from "lucide-react";

type Brief = { wanted: string; known: string[]; toAsk: string[] };
type State = { status: "loading" } | { status: "ready"; brief: Brief } | { status: "error"; message: string };

/**
 * TALEP ÖZETİ (kurucu, 2026-12-03). Koyu kutunun içeriğidir; kutuyu sayfa
 * çizer. Pro firmada sayfa açılınca özet istenir: talep başına bir kez yazılır,
 * sonra saklanan özet gelir; firmanın aylık hakkından düşmez. Pro olmayan firma
 * kilitli tanıtımı görür ve uca hiç gidilmez. Özet gelmezse sayfa özetsiz
 * çalışır.
 */
export function RequestBriefCard({ requestId, enabled }: { requestId: string; enabled: boolean }) {
  if (!enabled) {
    return (
      <div data-testid="request-brief-locked">
        <p className="text-[13px] leading-6 text-[#e8eeec]/80">
          Alıcının ne istediğini ve teklif vermeden önce sormanız gerekenleri yapay zekâ kısaca çıkarır.
        </p>
        <Link
          href="/panel/plan"
          className="mt-3 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#e8eeec]/90"
        >
          <Lock className="h-3 w-3" aria-hidden />
          Profesyonel üyelikte
        </Link>
      </div>
    );
  }
  return <LiveBrief requestId={requestId} />;
}

function LiveBrief({ requestId }: { requestId: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    fetch("/api/request-brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId }),
    })
      .then(async (response) => {
        const value = (await response.json().catch(() => ({}))) as { ok?: boolean; brief?: Brief; message?: string };
        if (!alive) return;
        if (response.ok && value.ok && value.brief?.wanted) setState({ status: "ready", brief: value.brief });
        else setState({ status: "error", message: value.message ?? "Özet şu an hazırlanamadı." });
      })
      .catch(() => {
        if (alive) setState({ status: "error", message: "Özet şu an hazırlanamadı." });
      });
    return () => {
      alive = false;
    };
  }, [requestId]);

  if (state.status === "loading") {
    return (
      <p data-testid="request-brief-loading" className="flex items-center gap-1.5 text-[13px] text-[#e8eeec]/70">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Özet hazırlanıyor
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p data-testid="request-brief-error" className="text-[13px] text-[#e8eeec]/60">
        {state.message}
      </p>
    );
  }

  const { brief } = state;
  return (
    <dl data-testid="request-brief" className="space-y-2.5 text-[13px] leading-6">
      <div>
        <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#aebbb7]">İstenen</dt>
        <dd className="text-[#e8eeec]/90">{brief.wanted}</dd>
      </div>
      {brief.known.length ? (
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#aebbb7]">Bilinenler</dt>
          <dd className="text-[#e8eeec]/85">{brief.known.join(" · ")}</dd>
        </div>
      ) : null}
      {brief.toAsk.length ? (
        <div>
          <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#aebbb7]">Teklif öncesi sorulacak</dt>
          <dd className="text-[#e8eeec]/85">{brief.toAsk.join(" · ")}</dd>
        </div>
      ) : null}
    </dl>
  );
}
