"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const GUARD_MARK = "talepoLeaveGuard";

/**
 * GERİ TUŞU ONAYI (kurucu, 2026-12-06: "yanlışlıkla geriye bastı, site
 * sormadı").
 *
 * Tarayıcı geri tuşu için kendi penceresini açtırmaz; bu yüzden form
 * başladığında aynı adrese bir geçmiş kaydı eklenir. Geri tuşu önce bu kaydı
 * tüketir: sayfa yerinde kalır ve sayfanın kendi onay penceresi açılır.
 * "Kal" kaydı yeniden kurar, "Çık" bir adım daha geri gider. Sayfa yenileme
 * ve sekme kapatma için tarayıcının kendi uyarısı (beforeunload) kullanılır.
 *
 * Koruma kalktığında (talep yayınlandı ya da cümle silindi) eklenen kayıt
 * geride kalabilir; o zaman geri tuşu kişiyi sormadan bir adım daha geri
 * götürür, aynı adreste iki kez basmak gerekmez.
 */
export function useLeaveGuard(active: boolean) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const armedRef = useRef(false);
  const activeRef = useRef(active);
  const leavingRef = useRef(false);

  useEffect(() => {
    activeRef.current = active;
    if (!active || armedRef.current || leavingRef.current) return;
    try {
      window.history.pushState({ ...(window.history.state ?? {}), [GUARD_MARK]: true }, "", window.location.href);
      armedRef.current = true;
    } catch {
      /* geçmiş API kapalıysa koruma yalnız beforeunload ile çalışır */
    }
  }, [active]);

  useEffect(() => {
    const onPopState = () => {
      if (!armedRef.current || leavingRef.current) return;
      armedRef.current = false;
      if (activeRef.current) {
        setConfirmOpen(true);
        return;
      }
      leavingRef.current = true;
      window.history.back();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!activeRef.current || leavingRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, []);

  const stay = useCallback(() => {
    setConfirmOpen(false);
    if (armedRef.current || !activeRef.current) return;
    try {
      window.history.pushState({ ...(window.history.state ?? {}), [GUARD_MARK]: true }, "", window.location.href);
      armedRef.current = true;
    } catch {
      /* yok sayılır */
    }
  }, []);

  const leave = useCallback(() => {
    setConfirmOpen(false);
    leavingRef.current = true;
    const here = window.location.href;
    window.history.back();
    /* Sekme doğrudan bu sayfayla açıldıysa geride sayfa yoktur: ana sayfaya git. */
    window.setTimeout(() => {
      if (window.location.href === here) window.location.assign("/");
    }, 600);
  }, []);

  return { confirmOpen, stay, leave };
}
