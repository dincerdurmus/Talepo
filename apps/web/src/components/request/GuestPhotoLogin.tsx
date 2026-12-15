"use client";

import { useEffect, useRef, useState } from "react";

export function GuestPhotoLogin({ onContinue, onCancel }: {
  onContinue: (keep: boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function proceed(keep: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await onContinue(keep);
    } catch {
      setBusy(false);
      setError(keep
        ? "Görsel saklanamadı. Girişten sonra yeniden ekleyebilirsin."
        : "Taslak saklanamadı. Tarayıcıdaki site verisi ayarlarını kontrol et.");
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="guest-photo-title" className="m-auto w-[min(90vw,420px)] rounded-3xl bg-white p-6 text-[#0f1f1d] backdrop:bg-black/40"
      onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
      <h2 id="guest-photo-title" className="text-lg font-semibold">Giriş yaparken görselin saklansın mı?</h2>
      <p className="mt-2 text-sm leading-6">
        Görsel ve kapak seçimi yalnızca bu sekmede saklanır. 30 dakika içinde geri döndüğünde
        görseli taslağında görüp yayından önce kontrol edebilirsin.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-amber-900">{error}</p>}
      <div className="mt-5 grid gap-2 text-sm font-semibold">
        <button type="button" disabled={busy} className="rounded-xl bg-teal-700 p-3 text-white" onClick={() => void proceed(true)}>Görseli sakla ve giriş yap</button>
        <button type="button" disabled={busy} className="rounded-xl border border-teal-700/30 p-3" onClick={() => void proceed(false)}>Girişten sonra yeniden ekle</button>
        <button type="button" disabled={busy} className="p-3" onClick={onCancel}>Düzenlemeye dön</button>
      </div>
    </dialog>
  );
}
