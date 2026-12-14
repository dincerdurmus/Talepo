"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { assistantInstruction, readConnectFile, reviewDraft } from "@/lib/request/connect";

export function ConnectImport({ onAccept }: { onAccept: (text: string) => void }) {
  const fileRead = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  function reset() {
    fileRead.current++;
    setValue("");
    setPreview("");
    setError("");
    setCopyStatus("");
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog"
        className="min-h-11 text-sm font-semibold text-[#0f766e] hover:underline"
        onClick={() => { dialog.current?.showModal(); input.current?.focus(); }}>
        Taslak aktar
      </button>
      <dialog ref={dialog} onClose={reset} aria-labelledby="connect-heading"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-3xl bg-white p-5 text-[#0f1f1d] shadow-xl backdrop:bg-black/35 sm:p-7">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-[#0f766e]">Talepo Connect</span>
          <button type="button" className="grid size-11 place-items-center rounded-full hover:bg-[#f4f7f6]"
            aria-label="Kapat" onClick={() => dialog.current?.close()}><X size={20} /></button>
        </div>
        <h2 id="connect-heading" className="text-2xl font-semibold tracking-tight">
          {preview ? "Talebini kontrol et" : "Taslağını aktar"}
        </h2>
        {preview ? (
          <>
            <p className="my-4 whitespace-pre-wrap rounded-2xl bg-[#f4f7f6] p-4 [overflow-wrap:anywhere]">{preview}</p>
            <p className="text-sm">Maira bu metni inceleyecek. Talebin henüz yayınlanmayacak.</p>
          </>
        ) : (
          <>
            <label htmlFor="connect-input" className="my-3 block text-sm leading-6">
              Asistanınla hazırladığın talep metnini buraya yapıştır. Sohbet geçmişini ve kişisel bilgilerini ekleme.
            </label>
            <textarea ref={input} id="connect-input" rows={5} value={value} autoComplete="off"
              aria-invalid={Boolean(error)} aria-describedby="connect-error"
              className="w-full rounded-2xl border border-[#0f1f1d]/20 p-3 text-base focus:outline-[#0f766e]"
              onChange={event => { fileRead.current++; setValue(event.target.value); setError(""); }} />
            {!value.trim() && (
              <label className="my-2 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-[#f4f7f6] px-4 text-sm font-semibold text-[#0f766e] focus-within:ring-2">
                Taslak dosyası seç
                <input type="file" accept=".json,application/json" className="sr-only"
                  onChange={async event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (!file) return;
                    const attempt = ++fileRead.current;
                    const result = await readConnectFile(file);
                    if (attempt !== fileRead.current || !dialog.current?.open) return;
                    setError(result.error);
                    if (result.text) {
                      setValue(result.text);
                      input.current?.focus();
                    }
                  }} />
              </label>
            )}
            <p id="connect-error" role="alert" className="text-sm text-red-800">{error}</p>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium text-[#0f766e]">Asistanımdan nasıl taslak isterim?</summary>
              <p className="mt-2 select-text leading-6">{assistantInstruction}</p>
              <button type="button" className="min-h-11 font-semibold text-[#0f766e]" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(assistantInstruction);
                  setCopyStatus("Kopyalandı. Asistanının sohbetine yapıştırabilirsin.");
                } catch { setCopyStatus("Yukarıdaki metni seçip kopyalayabilirsin."); }
              }}>Yönergeyi kopyala</button>
              <p role="status">{copyStatus}</p>
            </details>
          </>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3 text-sm font-semibold">
          <button type="button" className="min-h-11 px-2" onClick={() => dialog.current?.close()}>Vazgeç</button>
          {preview && <button type="button" className="min-h-11 px-2" onClick={() => {
            setValue(preview);
            setPreview("");
            requestAnimationFrame(() => input.current?.focus());
          }}>Düzenle</button>}
          <button type="button" disabled={!value.trim()} className="min-h-11 rounded-full bg-[#0f766e] px-5 text-white disabled:opacity-40"
            onClick={() => {
              if (!dialog.current?.open) return;
              if (!preview) {
                const result = reviewDraft(value);
                setError(result.error);
                setPreview(result.text);
                return;
              }
              dialog.current?.close();
              onAccept(preview);
            }}>{preview ? "Maira ile devam et" : "Önizle"}</button>
        </div>
      </dialog>
    </>
  );
}
