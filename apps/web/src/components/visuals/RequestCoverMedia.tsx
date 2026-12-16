/**
 * Talep kartının büyük görseli, "Keşfet akışı" tasarımı (kurucu onayı, 2026-12-06).
 *
 * 4:3 alan: talebin yerinin gece görüntüsü, sinyalin yanında ilçe ve koordinat; sol üstte
 * kategori, başlık ve bütçe; sağ üstte çağıranın verdiği durum etiketleri. Alıcının kendi
 * yüklediği kapak fotoğrafı varsa alanda o durur (gerçek fotoğraf önce gelir).
 *
 * Keşfet, Taleplerim ve gelen teklifler aynı görseli kullanır; değişen yalnız sağ üstteki
 * etiketler ve kartın altındaki satırlardır.
 */
import type { ReactNode } from "react";

import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { PlanetCover } from "@/components/visuals/PlanetCover";
import { resolveRequestCardMedia } from "@/lib/panel/request-card-media";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

type Props = {
  title: string;
  categoryName?: string | null;
  categorySlug?: string | null;
  city?: string | null;
  district?: string | null;
  coverImageUrl?: string | null;
  budgetLabel?: string | null;
  /** Sağ üst köşe: durum, teklif sayısı, acil gibi etiketler. */
  badges?: ReactNode;
  /** Biten ya da süresi geçen talepte görsel soluklaşır. */
  muted?: boolean;
  /** Liste önizlemesinde başlık ve tutar, kapağın dışında gösterilir. */
  geo?: boolean;
  className?: string;
};

const FRAME =
  "relative aspect-[4/3] w-full rounded-2xl ring-1 ring-black/[0.06] transition duration-300 group-hover:ring-teal-700/40";

export function RequestCoverMedia({
  title,
  categoryName,
  categorySlug,
  city,
  district,
  coverImageUrl,
  budgetLabel,
  badges,
  muted = false,
  geo = false,
  className = "",
}: Props) {
  if (geo) {
    return (
      <div className={`relative aspect-[4/3] overflow-hidden rounded-[14px] ${muted ? "opacity-60 saturate-50" : ""} ${className}`}>
        <RequestGeoCover
          title={title} city={city} district={district}
          categorySlug={categorySlug} coverImageUrl={coverImageUrl}
          animated={!muted}
        />
        {badges ? <div className="absolute right-3 top-3">{badges}</div> : null}
      </div>
    );
  }
  const accent = planetCoverAccent(categorySlug);
  const cover = resolvePlanetCover({ city: city ?? null, district: district ?? null });
  const media = resolveRequestCardMedia({ coverImageUrl, categorySlug });
  const ownPhoto = media.kind === "cover" ? media.src : null;
  const frame = `${FRAME}${muted ? " opacity-60 saturate-50" : ""}`;

  const overlay = (
    <>
      <span
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(180deg,rgba(2,6,10,0.78)_0%,rgba(2,6,10,0.35)_42%,rgba(2,6,10,0)_64%)]"
      />
      <span className="relative flex max-w-[70%] flex-col gap-1.5 px-[18px] py-4">
        {categoryName ? (
          <span className="font-mono text-[10px] font-medium tracking-[0.16em]" style={{ color: accent }}>
            {categoryName.toLocaleUpperCase("tr-TR")}
          </span>
        ) : null}
        <span className="line-clamp-2 text-[21px] font-semibold leading-[1.08] tracking-[-0.035em] text-white">
          {title}
        </span>
        {budgetLabel ? (
          <span className="font-mono text-[11px] tracking-[0.06em] text-[#c9d8d4]">
            {budgetLabel.toLocaleUpperCase("tr-TR")}
          </span>
        ) : null}
      </span>
      {badges ? <span className="absolute right-3 top-3 flex flex-col items-end gap-1">{badges}</span> : null}
    </>
  );

  if (ownPhoto) {
    return (
      <div className={`${frame} overflow-hidden bg-[#02060a]`} data-testid="request-cover-photo">
        {/* eslint-disable-next-line @next/next/no-img-element -- alıcının yüklediği kapak; boyutu bilinmiyor */}
        <img src={ownPhoto} alt={title} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        {overlay}
        <span className="absolute bottom-3 right-3.5 font-mono text-[10px] tracking-[0.12em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
          {cover.placeLabel}
        </span>
      </div>
    );
  }

  return (
    <PlanetCover cover={cover} accent={accent} labelAtSignal alt={`${title}, ${cover.placeLabel} gece görünümü`} className={frame}>
      {overlay}
    </PlanetCover>
  );
}

/** Sağ üst etiket tonları: yeni/olumlu, dikkat isteyen, nötr. */
export function CoverBadge({ tone, children }: { tone: "teal" | "amber" | "neutral"; children: ReactNode }) {
  const style =
    tone === "teal"
      ? "bg-[#ccfbf1] text-[#115e59]"
      : tone === "amber"
        ? "bg-[#fff7ed] text-[#c2410c]"
        : "bg-white/90 text-[#3b4a47]";
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${style}`}>
      {children}
    </span>
  );
}
