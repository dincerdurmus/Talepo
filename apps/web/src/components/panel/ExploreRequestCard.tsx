import Link from "next/link";
import { Sparkles, Zap } from "lucide-react";

import { PlanetCover } from "@/components/visuals/PlanetCover";
import { resolveRequestCardMedia } from "@/lib/panel/request-card-media";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

/*
 * Keşfet kartı, "Keşfet akışı" tasarımı (kurucu onayı, 2026-12-06): ızgarada büyük 4:3 görsel.
 * Görselde talebin yerinin gece görüntüsü, sinyalin yanında ilçe ve koordinat; sol üstte
 * kategori, başlık ve bütçe. Altında tam başlık, bütçe, teklif sayısı ve zaman.
 * Alıcının kendi yüklediği kapak fotoğrafı varsa görsel alanında o durur (gerçek fotoğraf
 * her zaman önce gelir); gezegen, kendi fotoğrafı olmayan taleplerin kapağıdır.
 */
type ExploreRequestCardProps = {
  href: string;
  title: string;
  categoryName: string;
  categorySlug?: string | null;
  city?: string | null;
  district?: string | null;
  coverImageUrl?: string | null;
  summary?: string | null;
  description?: string | null;
  budgetMin?: number | { toString(): string } | null;
  budgetMax?: number | { toString(): string } | null;
  currency?: string | null;
  offerCount: number;
  timeLabel: string;
  isUrgent?: boolean;
  isFeatured?: boolean;
  isFresh?: boolean;
  matchReason?: string | null;
  /** Multiple match reasons from smart matching */
  matchReasons?: string[] | null;
  /** 0–100 match score from RequestMatch when available */
  matchScore?: number | null;
  emphasizeTime?: boolean;
  /** Akıllı eşleştirmenin kısa nedeni; yalnız güçlü uyumda gelir (kurucu, 2026-12-03). */
  fitReason?: string | null;
};

export function ExploreRequestCard({
  href,
  title,
  categoryName,
  categorySlug,
  city,
  district,
  coverImageUrl,
  budgetMin,
  budgetMax,
  currency,
  offerCount,
  timeLabel,
  isUrgent,
  isFeatured,
  isFresh,
  matchReason,
  matchReasons,
  matchScore,
  emphasizeTime,
  fitReason,
}: ExploreRequestCardProps) {
  const budgetLabel = formatListingBudget(budgetMin, budgetMax, currency ?? "TRY");
  const accent = planetCoverAccent(categorySlug);
  const cover = resolvePlanetCover({ city: city ?? null, district: district ?? null });
  const media = resolveRequestCardMedia({ coverImageUrl, categorySlug });
  const ownPhoto = media.kind === "cover" ? media.src : null;
  const offerLabel = offerCount > 0 ? `${offerCount} teklif` : "Henüz teklif yok";
  const reasons = matchReasons && matchReasons.length > 0 ? matchReasons.slice(0, 3) : matchReason ? [matchReason] : [];

  const overlay = (
    <>
      <span
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(180deg,rgba(2,6,10,0.78)_0%,rgba(2,6,10,0.35)_42%,rgba(2,6,10,0)_64%)]"
      />
      <span className="relative flex max-w-[70%] flex-col gap-1.5 px-[18px] py-4">
        <span className="font-mono text-[10px] font-medium tracking-[0.16em]" style={{ color: accent }}>
          {categoryName.toLocaleUpperCase("tr-TR")}
        </span>
        <span className="line-clamp-2 text-[21px] font-semibold leading-[1.08] tracking-[-0.035em] text-white">
          {title}
        </span>
        {budgetLabel ? (
          <span className="font-mono text-[11px] tracking-[0.06em] text-[#c9d8d4]">
            {budgetLabel.toLocaleUpperCase("tr-TR")}
          </span>
        ) : null}
      </span>
      {isFresh || isUrgent || isFeatured ? (
        <span className="absolute right-3 top-3 flex flex-col items-end gap-1">
          {isFresh ? <span className="talepo-beacon-unread-chip">Yeni</span> : null}
          {isUrgent ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#fff7ed] px-2 py-0.5 text-[10px] font-semibold text-[#c2410c]">
              <Zap className="h-3 w-3" />
              Acil
            </span>
          ) : null}
          {isFeatured ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
              <Sparkles className="h-3 w-3" />
              Öne çıkan
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );

  return (
    <Link href={href} className="group flex flex-col gap-3 rounded-2xl outline-offset-4" data-testid="explore-request-card">
      {ownPhoto ? (
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#02060a] ring-1 ring-black/[0.06] transition duration-300 group-hover:ring-teal-700/40">
          {/* eslint-disable-next-line @next/next/no-img-element -- alıcının yüklediği kapak; boyutu bilinmiyor */}
          <img src={ownPhoto} alt={title} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          {overlay}
          <span className="absolute bottom-3 right-3.5 font-mono text-[10px] tracking-[0.12em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
            {cover.placeLabel}
          </span>
        </div>
      ) : (
        <PlanetCover
          cover={cover}
          accent={accent}
          labelAtSignal
          alt={`${title}, ${cover.placeLabel} gece görünümü`}
          className="relative aspect-[4/3] w-full rounded-2xl ring-1 ring-black/[0.06] transition duration-300 group-hover:ring-teal-700/40"
        >
          {overlay}
        </PlanetCover>
      )}

      <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
        <h2 className="line-clamp-2 text-[16px] font-semibold tracking-[-0.02em] text-[#0f1f1d]">{title}</h2>
        {budgetLabel ? <span className="text-[14px] font-medium text-[#0f1f1d]">{budgetLabel}</span> : null}
        <span className="text-[12.5px] text-[#5b6b68]">
          <span className="tabular-nums">{offerLabel}</span>
          {" · "}
          <span className={emphasizeTime ? "font-semibold text-teal-800" : undefined}>{timeLabel}</span>
        </span>
        {fitReason ? (
          <p data-testid="smart-fit-reason" className="mt-1 flex items-start gap-1 text-[12px] font-medium leading-5 text-teal-900/80">
            <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-teal-700/80" aria-hidden />
            {fitReason}
          </p>
        ) : null}
        {(typeof matchScore === "number" && matchScore > 0) || reasons.length > 0 ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            {typeof matchScore === "number" && matchScore > 0 ? (
              <span className="inline-flex items-center rounded-full bg-teal-800/10 px-2 py-0.5 font-semibold tabular-nums text-teal-900">
                Eşleşme %{Math.round(matchScore)}
              </span>
            ) : null}
            {reasons.map((reason) => (
              <span key={reason} className="font-medium text-[#0f1f1d]/45">
                {reason}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
