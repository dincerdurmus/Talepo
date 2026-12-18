"use client";

import { useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { readConnectFile, reviewDraft } from "@/lib/request/connect";

type View = "draft" | "preview";

export function ConnectImport({ onAccept }: { onAccept: (text: string) => void }) {
  const id = useId();
  const operation = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<View>("draft");
  const [value, setValue] = useState("");
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  function show(next: View) {
    // Ignore file and clipboard results once the user moves on.
    operation.current++;
    setError("");
    setView(next);
    requestAnimationFrame(() => {
      if (!dialog.current?.open) dialog.current?.showModal();
      if (dialog.current) dialog.current.scrollTop = 0;
      (next === "draft" ? input : heading).current?.focus({ preventScroll: true });
    });
  }

  function reset() {
    operation.current++;
    setValue("");
    setPreview("");
    setError("");
  }

  return (
    <>
      <div className="talepo-connect-links">
        <button type="button" aria-haspopup="dialog" onClick={() => show("draft")}>Taslak aktar</button>
      </div>
      <dialog ref={dialog} onClose={reset} aria-labelledby={id} className="talepo-connect">
        <header>
          Talep oluştur
          <button type="button" aria-label="Kapat" onClick={() => dialog.current?.close()}>
            <X aria-hidden size={20} strokeWidth={1.6} />
          </button>
        </header>
        <h2 ref={heading} tabIndex={-1} id={id}>
          {view === "preview" ? "Talebinizi kontrol edin" : "Taslağınızı aktarın"}
        </h2>
        {view === "preview" ? (
          <>
            <p className="connect-preview">{preview}</p>
            <p>Maira yalnızca bu metni inceleyecek. Talebiniz henüz yayımlanmayacak.</p>
            <footer>
              <button type="button" onClick={() => { setValue(preview); show("draft"); }}>Düzenle</button>
              <button type="button" className="connect-primary" onClick={() => {
                if (!dialog.current?.open) return;
                dialog.current.close();
                onAccept(preview);
              }}>Maira ile devam et</button>
            </footer>
          </>
        ) : (
          <>
            <p id={id + "-hint"}>Sadece talep metnini yapıştırın. Sohbet geçmişinizi, açık adresinizi ve kişisel bilgilerinizi eklemeyin.</p>
            <textarea key="draft" ref={input} aria-label="Talep metni" rows={5} value={value} autoComplete="off"
              placeholder="Talep metni" aria-invalid={Boolean(error)} aria-describedby={id + "-hint " + id + "-error"}
              onChange={event => { operation.current++; setValue(event.target.value); setError(""); }} />
            <p id={id + "-error"} role="alert">{error}</p>
            {!value.trim() && (
              <div className="connect-tools">
                <label>
                  Taslak dosyası seç
                  <input type="file" accept=".json,application/json"
                    onChange={async event => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (!file) return;
                      const attempt = ++operation.current;
                      const result = await readConnectFile(file);
                      if (attempt !== operation.current || !dialog.current?.open) return;
                      setError(result.error);
                      if (result.text) {
                        setValue(result.text);
                        input.current?.focus();
                      }
                    }} />
                </label>
              </div>
            )}
            <footer>
              <button type="button" onClick={() => dialog.current?.close()}>Vazgeç</button>
              <button type="button" disabled={!value.trim()} className="connect-primary" onClick={() => {
                const result = reviewDraft(value);
                if (result.error) {
                  setError(result.error);
                  input.current?.focus();
                  return;
                }
                setPreview(result.text);
                show("preview");
              }}>Önizle</button>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
