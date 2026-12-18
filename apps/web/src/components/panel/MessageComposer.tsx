"use client";

import { useCompanyCanWrite, CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowUp, ImageIcon, LoaderCircle, Sparkles, X } from "lucide-react";

import type { MessageRow } from "@/lib/message/attachment-group";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import { MAX_MESSAGE_IMAGES } from "@/lib/message/limits";
import { compressImageToDataUrl } from "@/lib/media/compress-image";

type MessageComposerProps = {
  conversationId: string;
  onSent: (rows: MessageRow[]) => void;
  canSend?: boolean;
  canSendImages?: boolean;
};

type PendingImage = {
  id: string;
  dataUrl: string;
  name: string;
  fingerprint: string;
};

const CLIENT_MAX_FILE_BYTES = 8_000_000;

function fingerprintFile(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function MessageComposer({
  conversationId,
  onSent,
  canSend: suppliedCanSend = true,
  canSendImages = false,
}: MessageComposerProps) {
  const canWrite = useCompanyCanWrite();
  const canSend = canWrite && suppliedCanSend;
  const router = useRouter();
  const instructionsId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [content, setContent] = useState("");
  const [images, setImages] = useState<PendingImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    const field = textRef.current;
    if (!field) return;
    const fit = () => {
      field.style.height = "auto";
      field.style.height = Math.min(168, field.scrollHeight + 2) + "px";
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [content]);

  async function onPickImages(fileList: FileList | null) {
    if (!fileList || !canSendImages) return;
    setError(null);

    const files = Array.from(fileList);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (images.length + files.length > MAX_MESSAGE_IMAGES) {
      setError("Bir mesaja en fazla 3 fotoğraf ekleyebilirsiniz.");
      return;
    }

    const next: PendingImage[] = [];
    const existing = new Set(images.map((item) => item.fingerprint));

    for (const file of files) {
      if (images.length + next.length >= MAX_MESSAGE_IMAGES) {
        setError("Bir mesaja en fazla 3 fotoğraf ekleyebilirsiniz.");
        break;
      }

      if (!file.type.startsWith("image/")) {
        setError("Yalnızca görsel dosyaları yüklenebilir (JPEG, PNG, WebP).");
        continue;
      }

      if (file.size > CLIENT_MAX_FILE_BYTES) {
        setError("Görsel en fazla 8 MB olabilir.");
        continue;
      }

      const fingerprint = fingerprintFile(file);
      if (existing.has(fingerprint)) continue;

      try {
        const dataUrl = await compressImageToDataUrl(file, {
          maxWidth: 1600,
          maxHeight: 1600,
          quality: 0.82,
          maxBytes: 700_000,
        });
        next.push({
          id: `${fingerprint}-${Date.now()}`,
          dataUrl,
          name: file.name,
          fingerprint,
        });
        existing.add(fingerprint);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Görsel hazırlanamadı.");
      }
    }

    if (next.length > 0) {
      setImages((current) => [...current, ...next].slice(0, MAX_MESSAGE_IMAGES));
    }
  }

  function removeImage(id: string) {
    setImages((current) => current.filter((item) => item.id !== id));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSending || !canSend) return;
    if (!content.trim() && images.length === 0) return;

    setIsSending(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            images.length > 0
              ? {
                  content: content.trim() || undefined,
                  images: images.map((item) => ({
                    imageDataUrl: item.dataUrl,
                    fileName: item.name,
                  })),
                }
              : { content },
          ),
        },
      );

      const result = (await response.json()) as
        | { ok: true; message: MessageRow }
        | { ok: true; messages: MessageRow[] }
        | { ok?: false; message?: string };

      if (!response.ok || !result.ok) {
        throw new Error((!result.ok && result.message) || "Mesaj gönderilemedi.");
      }

      // Yalnızca sunucunun kaydettiği satırları, kimlikleriyle göster.
      onSent("messages" in result ? result.messages : [result.message]);

      // Preserve edits and image selections made while the request was in flight.
      setContent(current => current === content ? "" : current);
      setImages(current => current.filter(item => !images.some(sent => sent.id === item.id)));
      router.refresh();
    } catch (sendError) {
      setError(
        sendError instanceof Error
          ? sendError.message
          : "Mesaj gönderilirken bir hata oluştu.",
      );
    } finally {
      setIsSending(false);
    }
  }

  if (!canWrite) return <CompanyReadOnlyNotice />;

  const canSubmit =
    canSend && !isSending && Boolean(content.trim() || images.length > 0);

  return (
    <form onSubmit={handleSubmit} className="tm-composer">
      {!canSend && (
        <p className="tm-compose-note">Bu yazışma şu anda salt okunur.</p>
      )}
      {error && (
        <p className="tm-compose-error" role="alert">{error}</p>
      )}
      {images.length > 0 && (
        <div className="tm-attachments">
          {images.map((item) => (
            <div key={item.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.dataUrl} alt={item.name} />
              <button
                type="button"
                onClick={() => removeImage(item.id)}
                aria-label={`${item.name} fotoğrafını kaldır`}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {canSend && content.trim() && (
        <MairaDraft
          conversationId={conversationId}
          content={content}
          disabled={isSending}
          onApply={(draft) => {
            setContent(draft);
            textRef.current?.focus();
          }}
        />
      )}
      <div className="tm-compose-field">
        {canSendImages && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              hidden
              onChange={(event) => void onPickImages(event.target.files)}
            />
            <button
              type="button"
              disabled={!canSend || isSending || images.length >= MAX_MESSAGE_IMAGES}
              onClick={() => fileInputRef.current?.click()}
              className="tm-attach"
              aria-label="Fotoğraf ekle"
              title="Fotoğraf ekle"
            >
              <ImageIcon size={22} strokeWidth={1.65} />
            </button>
          </>
        )}
        <textarea
          ref={textRef}
          rows={1}
          aria-label="Mesajınız"
          aria-describedby={canSend ? instructionsId : undefined}
          onKeyDown={event => {
            if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (canSubmit && !event.repeat) event.currentTarget.form?.requestSubmit();
          }}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder={
            images.length > 0
              ? "İsteğe bağlı açıklama yazın…"
              : "Mesajınızı yazın…"
          }
          disabled={!canSend}
        />
        <button
          type="submit"
          disabled={!canSubmit}
          className="tm-send"
          aria-label="Mesaj gönder"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          title="Gönder (Ctrl + Enter veya ⌘ + Enter)"
        >
          {isSending ? (
            <LoaderCircle size={20} className="animate-spin" />
          ) : (
            <ArrowUp size={22} strokeWidth={1.85} />
          )}
        </button>
      </div>
      {canSend && (
        <p id={instructionsId} className={images.length ? "tm-compose-note" : "sr-only"}>
          <span className="sr-only">
            Enter ile alt satıra geçin. Göndermek için Ctrl + Enter veya ⌘ + Enter kullanın.
          </span>
          {canSendImages && "Mesaj başına en fazla 3 fotoğraf. Görseller otomatik denetlenir."}
        </p>
      )}
    </form>
  );
}

function MairaDraft({ conversationId, content, disabled, onApply }: {
  conversationId: string;
  content: string;
  disabled: boolean;
  onApply: (draft: string) => void;
}) {
  const drawer = useRef<HTMLDetailsElement>(null);
  const [suggestion, setSuggestion] = useState<{ source: string; draft: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");

  async function prepare() {
    if (busy || disabled) return;
    setBusy(true);
    setIssue("");
    const fallback = "Maira şu anda yanıt veremiyor. Mesajınızı kendiniz yazabilirsiniz.";
    try {
      const response = await fetch(`/api/conversations/${conversationId}/negotiation-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: content.trim() }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.draft) {
        setIssue(result.message || fallback);
      } else {
        setSuggestion({ source: content, draft: result.draft });
      }
    } catch {
      setIssue(fallback);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setSuggestion(null);
    setIssue("");
    if (drawer.current) drawer.current.open = false;
  }

  const changed = suggestion && content !== suggestion.source;
  return (
    <details className="tm-maira" ref={drawer}>
      <summary><Sparkles size={15} aria-hidden /> Maira ile düzenle</summary>
      {suggestion ? (
        <>
          <p role="status">{suggestion.draft}</p>
          {changed && <p>Mesajınız değişti. Öneri önceki metne ait.</p>}
          <button type="button" disabled={disabled || Boolean(changed)} onClick={() => {
            onApply(suggestion.draft);
            close();
          }}>Taslağı kullan</button>
          <button type="button" onClick={close}>Vazgeç</button>
        </>
      ) : (
        <>
          <p>Yazdığınız metin, rolünüz, kategori ve teklif aşaması yapay zekâya iletilir.
            Sohbet geçmişi ve ekler paylaşılmaz. Göndermeden önce öneriyi inceleyebilirsiniz.</p>
          {issue && <p role="alert">{issue}</p>}
          <button type="button" disabled={disabled || busy} onClick={prepare} aria-busy={busy}>
            {busy ? "Düzenleniyor…" : `Taslak hazırla · ${MAIRA_COSTS.negotiation} kredi veya deneme hakkı`}
          </button>
        </>
      )}
    </details>
  );
}
