"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";

import { parseRequestDraft, REQUEST_DRAFT_KEY } from "@/lib/request-composer/request-draft";

/** /talep sayfasının yarım talep anahtarı (app/talep/page.tsx PENDING_DRAFT_KEY ile aynı). */
const PENDING_REQUEST_DRAFT_KEY = "talepo:pending-request-draft:v1";
const PENDING_DRAFT_TTL_MS = 30 * 60 * 1000;

/**
 * E-POSTA DOĞRULAMA (2026-11-28).
 *
 * Jeton URL'den okunur ve yalnız sunucuya geri gönderilir; istemci onu
 * çözmeye çalışmaz. Geçersiz ya da süresi dolmuş jeton için sunucu tek ve
 * aynı mesajı döner.
 */
export default function EpostaDogrulaPage() {
  return (
    <Suspense fallback={<Shell />}>
      <EpostaDogrulaContent />
    </Suspense>
  );
}

function Shell({ children }: { children?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-16">
      <div className="rounded-[24px] border border-[#0f1f1d]/8 bg-white p-7 shadow-[0_12px_35px_rgba(0,0,0,0.035)]">
        {children}
      </div>
    </main>
  );
}

type State =
  | { kind: "working" }
  | { kind: "done"; message: string; pendingRequest: boolean }
  | { kind: "failed"; message: string };

function EpostaDogrulaContent() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>(
    token ? { kind: "working" } : { kind: "failed", message: "Doğrulama bağlantısı eksik görünüyor." },
  );
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const response = await fetch("/api/auth/email/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = (await response.json()) as { ok?: boolean; message?: string };
        if (!response.ok || !data.ok) {
          setState({ kind: "failed", message: data.message ?? "E-posta doğrulanamadı." });
          return;
        }
        /* Yayın e-posta yüzünden bekliyorsa kişi talebine döner (2026-12-06). */
        let pendingRequest = false;
        try {
          const now = Date.now();
          pendingRequest = Boolean(
            parseRequestDraft(window.localStorage.getItem(PENDING_REQUEST_DRAFT_KEY), now, PENDING_DRAFT_TTL_MS) ??
            parseRequestDraft(window.localStorage.getItem(REQUEST_DRAFT_KEY), now),
          );
        } catch {
          pendingRequest = false;
        }
        setState({ kind: "done", message: data.message ?? "E-posta adresiniz doğrulandı.", pendingRequest });
      } catch {
        setState({ kind: "failed", message: "Bağlantı kurulamadı. İnternet bağlantınızı kontrol edin." });
      }
    })();
  }, [token]);

  if (state.kind === "working") {
    return (
      <Shell>
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold text-[#0f1f1d]">E-posta adresiniz doğrulanıyor</h1>
      </Shell>
    );
  }

  if (state.kind === "done") {
    return (
      <Shell>
        <CircleCheck className="h-8 w-8 text-teal-600" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold text-[#0f1f1d]">{state.message}</h1>
        {state.pendingRequest ? (
          <>
            <p className="mt-2 text-sm leading-relaxed text-[#0f1f1d]/65">
              Talebinize dönerek kaldığınız yerden devam edebilirsiniz.
            </p>
            <Link
              href="/talep"
              className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[#0f766e] text-sm font-medium text-white transition hover:bg-[#115e59]"
            >
              Talebime dön
            </Link>
          </>
        ) : null}
        <Link
          href="/panel"
          className={`${state.pendingRequest ? "mt-3 border border-[#0f1f1d]/12 bg-white text-[#0f1f1d] hover:bg-[#f6f8f7]" : "mt-6 bg-[#0f1f1d] text-white hover:bg-[#0f1f1d]/90"} inline-flex h-12 w-full items-center justify-center rounded-2xl text-sm font-medium transition`}
        >
          Panele git
        </Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <CircleAlert className="h-8 w-8 text-rose-600" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold text-[#0f1f1d]">Doğrulanamadı</h1>
      <p role="alert" className="mt-2 text-sm leading-relaxed text-[#0f1f1d]/65">{state.message}</p>
      <p className="mt-3 text-sm leading-relaxed text-[#0f1f1d]/75">
        Profilinizde Giriş ve güvenlik sekmesini açıp e-posta doğrulama bağlantısını yeniden gönderebilirsiniz.
      </p>
      <Link
        href="/panel/profil?sekme=giris"
        className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-2xl bg-[#0f1f1d] text-sm font-medium text-white transition hover:bg-[#0f1f1d]/90"
      >
        Giriş ve güvenliği aç
      </Link>
    </Shell>
  );
}
