"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ImageUp, MapPin } from "lucide-react";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { IllustrationPreview } from "@/components/request/IllustrationPreview";
import type { usePendingRequestPhotos } from "@/hooks/usePendingRequestPhotos";
import type { ChatDraft } from "@/lib/printing/chat";
import { products } from "@/lib/printing/catalog";
import { getBuiltInCategoryById } from "@/lib/request-category-engine";
import { illustrationPrompt, visualFacts } from "@/lib/request/illustration";
import { prepareRequestPhoto } from "@/lib/request/request-media-client";
import css from "./ChatCover.module.css";

type Props = {
  draft: ChatDraft;
  photos: ReturnType<typeof usePendingRequestPhotos>;
  getIllustrationDraftId?: () => string;
  onClose: () => void;
};

type Source = "location" | "current" | "library" | "file";

function productFacts(draft: ChatDraft) {
  if (draft.job) {
    const item = products.find(p => p.id === draft.job?.productId);
    return visualFacts([{ key: "productType", displayValue: item?.name }]);
  }
  if (!draft.categoryId || ["services", "real-estate"].includes(draft.categoryId)) return [];
  return visualFacts(draft.answers?.filter(a => !["skip_optional", "unknown", "no_preference"].includes(a.value))
    .map(a => ({ key: a.key, displayValue: a.display })));
}

// Carry the disclosure into the actual file. A CSS badge would disappear on
// the seller's screen and in downloads. Keep it inside the wide cover crop.
async function labelledCategoryPhoto(img: HTMLImageElement, slug: string) {
  await img.decode();
  const canvas = document.createElement("canvas");
  const { naturalWidth: width, naturalHeight: height } = img;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Kapak hazırlanamadı.");
  ctx.drawImage(img, 0, 0);
  const size = Math.round(width / 35);
  const label = "Temsili görsel";
  ctx.font = "500 " + size + "px sans-serif";
  const badgeWidth = ctx.measureText(label).width + size;
  const x = width - badgeWidth - size;
  const y = Math.round(height * 0.54);
  ctx.fillStyle = "rgba(4, 30, 26, .84)";
  ctx.fillRect(x, y, badgeWidth, size * 1.6);
  ctx.fillStyle = "white";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + size / 2, y + size * 0.8);
  const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!jpeg) throw new Error("Kapak hazırlanamadı.");
  return prepareRequestPhoto(new File([jpeg], "Talepo-temsili-" + slug + ".jpg", { type: jpeg.type }));
}

export function ChatCover({ draft, photos, getIllustrationDraftId, onClose }: Props) {
  const category = getBuiltInCategoryById(draft.job ? "printing" : draft.categoryId ?? "");
  const library = category ? "/categories/home/" + category.id + ".webp" : null;
  const geo = { city: draft.city, district: draft.district, categorySlug: category?.id };
  const location = [draft.district, draft.city].filter(Boolean).join(", ");
  const current = photos.items[0];
  const [source, setSource] = useState<Source>(current && current.id === photos.coverId ? "current" : "location");
  const [keepAttachment, setKeepAttachment] = useState(!!current && !photos.coverId);
  const [staged, setStaged] = useState<{ file: File; url: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const thumbnail = useRef<HTMLImageElement>(null);
  const mounted = useRef(false);
  const facts = productFacts(draft);
  const preview = source === "current" ? current?.src : source === "file" ? staged?.url : undefined;
  const remove = !!current && source === "location" && !keepAttachment;
  const replacing = !!current && (source === "file" || source === "library");

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => () => {
    if (staged) URL.revokeObjectURL(staged.url);
  }, [staged]);

  function choose(next: Source) {
    setError("");
    setSource(next);
  }

  async function stage(file: File) {
    setError("");
    setBusy(true);
    let url: string | undefined;
    try {
      const prepared = await prepareRequestPhoto(file);
      url = URL.createObjectURL(prepared);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!mounted.current) return;
      setStaged({ file: prepared, url });
      url = undefined; // The staged file now owns the URL.
      choose("file");
    } catch (cause) {
      setError(url || !(cause instanceof Error) ? "Fotoğraf açılamadı. Başka bir görsel seçin." : cause.message);
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (source === "location") {
        if (remove) photos.remove(current.id);
        else photos.setCover(null);
      } else if (source === "current") {
        photos.setCover(current.id);
      } else {
        const file = source === "file" ? staged?.file
          : thumbnail.current && category && await labelledCategoryPhoto(thumbnail.current, category.id);
        // Closing the dialog while the image is being encoded cancels the save.
        if (!mounted.current) return;
        if (!file) throw new Error("Kapak hazırlanamadı.");
        if (current) photos.reset();
        photos.restore({ file, cover: true });
      }
      onClose();
    } catch {
      setError("Kapak kaydedilemedi. Lütfen tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={css.panel} data-testid="chat-cover">
    <p className={css.lead}>Bir kapak seçin veya konum görselini koruyun.</p>
    <div className={css.preview}>
      {source === "library" && library ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- Same-origin category photo, also used by the canvas. */}
        <img className={css.image} src={library} alt="Temsili kategori görseli"/>
        {location && <span className={css.location}><MapPin size={15}/>{location}</span>}
        <span className={css.badge}>Temsili görsel</span>
      </> : <RequestGeoCover {...geo} labelAtSignal={false} coverImageUrl={preview} eager />}
    </div>
    <input type="file" hidden ref={input} accept="image/jpeg,image/png,image/webp" disabled={busy}
      aria-label="Kapak için fotoğraf yükle" onChange={e => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (file) void stage(file);
      }}/>
    <button type="button" className={css.row} disabled={busy} onClick={() => input.current?.click()}>
      <span className={css.thumb}><ImageUp size={23}/></span>
      <span className={css.copy}><strong>Fotoğraf yükle</strong><small>JPEG, PNG veya WebP · En fazla 8 MB</small></span>
      <ChevronRight size={18}/>
    </button>
    {current && <button className={css.row} type="button" disabled={busy}
      aria-pressed={source === "current"} onClick={() => choose("current")}>
      <span className={css.thumb} style={{ backgroundImage: "url(" + current.src + ")" }}/>
      <span className={css.copy}><strong>Mevcut fotoğraf</strong><small>{current.name}</small></span>
      <span className={css.radio}/>
    </button>}
    {staged && <button className={css.row} type="button" disabled={busy}
      aria-pressed={source === "file"} onClick={() => choose("file")}>
      <span className={css.thumb} style={{ backgroundImage: "url(" + staged.url + ")" }}/>
      <span className={css.copy}><strong>Yeni fotoğraf</strong><small>{staged.file.name}</small></span>
      <span className={css.radio}/>
    </button>}
    {library && <button type="button" className={css.row} disabled={busy}
      aria-pressed={source === "library"} onClick={() => choose("library")}>
      <span className={css.thumb}>
        {/* eslint-disable-next-line @next/next/no-img-element -- The original image is needed for the labelled upload. */}
        <img className={css.image} ref={thumbnail} src={library} alt=""/>
      </span>
      <span className={css.copy}><strong>Kütüphaneden seç</strong><small>Temsili kategori görseli · Ücretsiz</small></span>
      <span className={css.radio}/>
    </button>}
    <button type="button" className={css.row} aria-pressed={source === "location"} disabled={busy}
      onClick={() => choose("location")}>
      <span className={css.thumb}><RequestGeoCover {...geo} thumb/></span>
      <span className={css.copy}><strong>Konum kapağı</strong><small>{location || "Varsayılan görsel"}</small></span>
      <span className={css.radio}/>
    </button>
    {current && source === "location" && <label className={css.keep}>
      <input type="checkbox" checked={keepAttachment} disabled={busy} onChange={e => setKeepAttachment(e.currentTarget.checked)}/>
      Fotoğrafı talebin ayrıntılarında göster
    </label>}
    {getIllustrationDraftId && illustrationPrompt(facts) && <details className={css.more}>
      <summary>Ürüne özel görsel seçenekleri</summary>
      <IllustrationPreview facts={facts} disabled={busy} draft={getIllustrationDraftId}
        onAdd={files => stage(files[0])}/>
    </details>}
    {(remove || replacing) && <p className={css.notice} role="status">
      {remove ? "Kaydettiğinizde fotoğraf talebinizden kaldırılacak." : "Kaydettiğinizde önceki fotoğraf değiştirilecek."}
    </p>}
    {error && <p role="alert" className={css.error}>{error}</p>}
    <button type="button" className={css.save} disabled={busy} onClick={save}>
      {busy ? "Hazırlanıyor…" : remove ? "Fotoğrafı kaldır ve kaydet" : "Kapağı kaydet"}<Check size={18}/>
    </button>
  </div>;
}
