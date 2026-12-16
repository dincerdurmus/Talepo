"use client";

/**
 * TALEBE ÖRNEK GÖRSEL SEÇİCİ (kurucu, 2026-12-13).
 *
 * "İnsanlar taleplerinde örnek görsel yüklemek isterlerse yüklesinler.
 * İsterlerse onu talep fotosu da yapabilsinler."
 *
 * İki yerde aynı görünümle çalışır:
 *  - talep yazılırken: görseller tarayıcıda bekler (`pending`), talep
 *    yayınlanınca sayfa onları yükler;
 *  - yayınlanmış talepte: görseller sunucudadır (`saved`), ekleme, silme ve
 *    talep fotosu seçimi hemen uygulanır.
 * Bileşen karar vermez: listeyi ve seçimi dışarıdan alır, değişikliği
 * dışarıya bildirir. Görsel isteğe bağlıdır; yayın kapısı değildir.
 */
import { IllustrationPreview } from "./IllustrationPreview";
import { visualFacts } from "@/lib/request/illustration";
import { useId, useRef, useState } from "react";
import { Camera, CheckCircle2, ImagePlus, LoaderCircle, Radio, Star, X } from "lucide-react";

import {
  REQUEST_MEDIA_COPY,
  REQUEST_MEDIA_LIMIT_MESSAGE,
  REQUEST_MEDIA_MAX_COUNT,
} from "@/lib/request/request-media";
import {
  REQUEST_MEDIA_TYPE_MESSAGE,
  prepareRequestPhoto,
} from "@/lib/request/request-media-client";

export type RequestMediaPickerItem = {
  /** Bekleyen görselde yerel kimlik, kayıtlı görselde sunucu kimliği. */
  id: string;
  src: string;
  name: string;
};

type Props = {
  items: RequestMediaPickerItem[];
  coverId: string | null;
  /** Hazırlanmış (türü ve boyutu uygun) dosyalar. Hata fırlatırsa mesajı gösterilir. */
  onAdd: (files: File[]) => void | Promise<void>;
  onRemove: (id: string) => void | Promise<void>;
  /** `null` talep fotosunu kaldırır. */
  onCoverChange: (id: string | null) => void | Promise<void>;
  disabled?: boolean;
  /** Kart içinde dar, sayfada geniş yerleşim. */
  compact?: boolean;
  illustration?: { facts: unknown; draft: () => string };
};

export function RequestMediaPicker({
  items,
  coverId,
  onAdd,
  onRemove,
  onCoverChange,
  disabled = false,
  compact = false,
  illustration,
}: Props) {
  const [declined,setDeclined] = useState("");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remaining = REQUEST_MEDIA_MAX_COUNT - items.length;
  const canAdd = !disabled && !busy && remaining > 0;

  async function run(action: () => void | Promise<void>, fallback: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || disabled) return;
    const incoming = [...fileList].slice(0, Math.max(0, remaining));
    const overflow = fileList.length > incoming.length;
    await run(async () => {
      const prepared: File[] = [];
      let firstProblem: string | null = overflow ? REQUEST_MEDIA_LIMIT_MESSAGE : null;
      for (const file of incoming) {
        try {
          prepared.push(await prepareRequestPhoto(file));
        } catch (cause) {
          firstProblem ??= `${file.name}: ${cause instanceof Error ? cause.message : REQUEST_MEDIA_TYPE_MESSAGE}`;
        }
      }
      if (prepared.length > 0) await onAdd(prepared);
      if (firstProblem) throw new Error(firstProblem);
    }, "Görsel eklenemedi.");
    if (inputRef.current) inputRef.current.value = "";
  }

  if (compact) {
    const item = items[0];
    const usePhoto = Boolean(item && item.id === coverId);
    const changeCover = (id: string | null) => {
      if (id !== coverId) void run(() => onCoverChange(id), "Kapak değiştirilemedi.");
    };
    return (
      <fieldset data-testid="request-media-picker" className="compose-picker" disabled={disabled || busy}>
        <legend>Talep kapağı</legend>
        <div className="compose-picker-top">
          <span data-testid="request-media-count">{items.length} / {REQUEST_MEDIA_MAX_COUNT} fotoğraf</span>
          {item ? (
            <button type="button" data-testid="request-media-remove"
              onClick={() => run(() => onRemove(item.id), "Fotoğraf kaldırılamadı.")}>
              <X size={16} aria-hidden /> Fotoğrafı kaldır
            </button>
          ) : (
            <button type="button" data-testid="request-media-add" disabled={!canAdd}
              onClick={() => inputRef.current?.click()}>
              {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : <ImagePlus size={16} aria-hidden />}
              Fotoğraf yükle
            </button>
          )}
        </div>
        <input ref={inputRef} id={inputId} type="file" accept="image/jpeg,image/png,image/webp"
          aria-label="Kapak için fotoğraf yükle" hidden disabled={!canAdd}
          onChange={(event) => void addFiles(event.target.files)} />
        <div className="compose-choices">
          <button type="button" aria-pressed={!usePhoto} onClick={() => changeCover(null)}>
            <Radio size={19} aria-hidden />
            <span>Konum sinyali<small>Varsayılan</small></span>
            {!usePhoto && <CheckCircle2 size={16} aria-hidden />}
          </button>
          <button type="button" data-testid="request-media-cover-toggle" aria-pressed={usePhoto}
            onClick={() => item ? changeCover(item.id) : inputRef.current?.click()}>
            {item ? (
              /* eslint-disable-next-line @next/next/no-img-element -- tarayıcıda tutulan yerel dosya */
              <img data-testid="request-media-item" data-cover={usePhoto} src={item.src} alt="" />
            ) : <Camera size={19} aria-hidden />}
            <span>Fotoğraf<small>{item ? "Yüklenen görsel" : "Fotoğraf seç"}</small></span>
            {usePhoto && <CheckCircle2 size={16} aria-hidden />}
          </button>
        </div>
        <p aria-live="polite">
          {usePhoto ? "Fotoğrafınız talep kartında görünecek."
            : item ? "Kapakta konum sinyali kalacak. Fotoğrafınız talebin ayrıntılarında görünecek."
            : "Fotoğraf seçmezseniz kapakta konum sinyali görünecek."}
        </p>
        {error && <p role="alert" data-testid="request-media-error">{error}</p>}
        {!item && illustration && <IllustrationPreview
          key={JSON.stringify(visualFacts(illustration.facts))} {...illustration} disabled={!canAdd} onAdd={onAdd} />}
      </fieldset>
    );
  }

  return (
    <div data-testid="request-media-picker" className="grid gap-3">
      <div className="grid gap-0.5">
        <span className="text-[14px] font-medium text-[#0f1f1d]">Örnek görsel eklemek ister misiniz?</span>
        <span className="text-[12.5px] text-[#0f1f1d]/55">
          Zorunlu değil ·{" "}
          <span className="font-mono" data-testid="request-media-count">
            {items.length > 1 ? items.length + " görsel" : items.length + " / " + REQUEST_MEDIA_MAX_COUNT}
          </span>
        </span>
      </div>

      <ul className="m-0 grid list-none gap-2.5 p-0 grid-cols-2 sm:grid-cols-5">
        {items.map((item) => {
          const isCover = item.id === coverId;
          return (
            <li
              key={item.id}
              data-testid="request-media-item"
              data-cover={isCover ? "true" : "false"}
              className={`relative aspect-square overflow-hidden rounded-2xl bg-[#eef3f2] ring-1 ${
                isCover ? "ring-2 ring-[#0f766e]" : "ring-black/[0.08]"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- kişinin kendi seçtiği görsel; boyutu bilinmiyor */}
              <img src={item.src} alt={item.name} className="absolute inset-0 h-full w-full object-cover" />
              <button
                type="button"
                data-testid="request-media-cover-toggle"
                aria-pressed={isCover}
                aria-label={isCover ? "Talep fotosunu kaldır" : "Talep fotosu yap"}
                title={isCover ? "Talep fotosu" : "Talep fotosu yap"}
                disabled={disabled || busy}
                onClick={() => run(() => onCoverChange(isCover ? null : item.id), "Talep fotosu değiştirilemedi.")}
                className={`absolute bottom-1 left-1 inline-flex h-11 min-w-11 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-[12px] font-semibold ${
                  isCover ? "bg-[#0f766e] text-white" : "bg-white/95 text-[#0f1f1d]"
                }`}
              >
                <Star className="h-[15px] w-[15px]" aria-hidden fill={isCover ? "currentColor" : "none"} />
                {isCover ? <span>Talep fotosu</span> : null}
              </button>
              <button
                type="button"
                data-testid="request-media-remove"
                aria-label={`${item.name} görselini kaldır`}
                disabled={disabled || busy}
                onClick={() => run(() => onRemove(item.id), "Görsel kaldırılamadı.")}
                className="absolute right-1 top-1 inline-flex h-11 w-11 items-center justify-center"
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0f1f1d]/85 text-white">
                  <X className="h-[14px] w-[14px]" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
        {remaining > 0 ? (
          <li className={items.length === 0 ? "col-span-full" : "aspect-square"}>
            <label
              htmlFor={inputId}
              data-testid="request-media-add"
              aria-disabled={!canAdd}
              className={`flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#0f1f1d]/20 bg-white text-center text-[13px] font-semibold text-[#0f1f1d] ${
                items.length === 0 ? "min-h-12 flex-row" : "h-full flex-col"
              } ${
                canAdd ? "cursor-pointer hover:border-[#0f766e]/60" : "cursor-not-allowed opacity-60"
              }`}
            >
              {busy ? (
                <LoaderCircle className="h-5 w-5 animate-spin text-[#0f766e]" aria-hidden />
              ) : (
                <ImagePlus className="h-5 w-5 text-[#0f766e]" aria-hidden />
              )}
              Görsel ekle
            </label>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!canAdd}
              className="sr-only"
              onChange={(event) => void addFiles(event.target.files)}
            />
          </li>
        ) : null}
      </ul>

      {items.length === 0 && illustration && <IllustrationPreview
        key={JSON.stringify(visualFacts(illustration.facts))} {...illustration} disabled={!canAdd} onAdd={onAdd}/>}
      {items.length === 1 && !coverId && declined !== items[0].id ? (
        <fieldset className="min-w-0 rounded-2xl bg-[#f2f8f7] p-3">
          <legend className="text-sm font-medium">Bu görsel talebinizin başlık fotoğrafı olsun mu?</legend>
          <p className="mb-2 text-xs leading-5">Evet derseniz herkes kartta görür. Aksi halde yalnızca talebin görsellerinde kalır.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className="min-h-11 rounded-xl bg-teal-700 px-3 text-sm font-medium text-white"
              onClick={()=>run(()=>onCoverChange(items[0].id),"Başlık fotoğrafı seçilemedi.")}>Evet, kullan</button>
            <button type="button" disabled={disabled || busy} className="min-h-11 rounded-xl border border-teal-700/25 bg-white px-3 text-sm text-teal-800"
              onClick={()=>setDeclined(items[0].id)}>Hayır, sinyal kalsın</button>
          </div>
        </fieldset>
      ) : <p className="m-0 text-[12.5px] leading-5 text-[#0f1f1d]/65">
        {coverId ? "Kartta başlık fotoğrafı görünecek. Yıldıza dokunarak sinyale dönebilirsiniz." :
          items.length ? "Kartta sinyal görünecek. Yıldıza dokunarak başlık fotoğrafı seçebilirsiniz." : REQUEST_MEDIA_COPY}
      </p>}
      {error ? (
        <p role="alert" data-testid="request-media-error" className="m-0 rounded-xl bg-[#fdecec] px-3 py-2 text-[13px] text-[#8a1f1f]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
