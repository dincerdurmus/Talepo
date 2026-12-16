"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { signalInput } from "./ProfileSignal";

export function ProfilePhoneField({ phone }: { phone: string }) {
  const router = useRouter();
  const [value, setValue] = useState(phone);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);
    setSaved(false);

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: value }),
      });
      const data = (await response.json()) as { ok: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setError(data.message ?? "Telefon güncellenemedi.");
        return;
      }
      setSaved(true);
      setEditing(false);
      router.refresh();
    } catch {
      setError("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    const visible = phone ? phone.replace(/\d(?=(?:\D*\d){2})/g, "•") : "Eklenmedi";
    return (
      <div className="tp-profile-phone">
        <span>Telefon</span>
        <p>{visible}</p>
        <button type="button" onClick={() => { setSaved(false); setEditing(true); }}>
          Düzenle
        </button>
        {saved && <small role="status">Telefon kaydedildi.</small>}
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <label>
        Telefon
        <input
          type="tel"
          autoComplete="tel"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="05xx xxx xx xx"
          className={signalInput}
          disabled={busy}
        />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Telefonu kaydet
        </button>
        <button type="button" disabled={busy} onClick={() => {
          setValue(phone);
          setError(null);
          setEditing(false);
        }}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}
