"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Loader2 } from "lucide-react";

import { StatusAction, StatusSurface } from "@/components/auth/StatusSurface";
import styles from "@/components/auth/StatusSurface.module.css";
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
    <Suspense fallback={<StatusSurface title="E-posta doğrulama" />}>
      <EpostaDogrulaContent />
    </Suspense>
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
      <StatusSurface
        title="E-posta adresiniz doğrulanıyor"
        badge={<Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
      />
    );
  }

  if (state.kind === "done") {
    return (
      <StatusSurface title={state.message} badge={<CircleCheck aria-hidden="true" />}>
        {state.pendingRequest ? (
          <>
            <p>Talebinize dönerek kaldığınız yerden devam edebilirsiniz.</p>
            <StatusAction href="/talep">Talebime dön</StatusAction>
            <Link href="/panel" className={styles.secondary}>Panele git</Link>
          </>
        ) : (
          <StatusAction href="/panel">Panele git</StatusAction>
        )}
      </StatusSurface>
    );
  }

  return (
    <StatusSurface title="E-posta doğrulanamadı" badge={<CircleAlert aria-hidden="true" />}>
      <p role="alert">{state.message}</p>
      <p>Profilinizdeki Giriş ve güvenlik bölümünden yeni bir doğrulama bağlantısı isteyebilirsiniz.</p>
      <StatusAction href="/panel/profil?sekme=giris">Giriş ve güvenliği aç</StatusAction>
    </StatusSurface>
  );
}
