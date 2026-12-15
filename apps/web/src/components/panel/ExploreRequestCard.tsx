import Link from "next/link";
import { Sparkles, Zap } from "lucide-react";

import { CoverBadge, RequestCoverMedia } from "@/components/visuals/RequestCoverMedia";
import { formatListingBudget } from "@/lib/visuals/category-visuals";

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
  const offerLabel = offerCount > 0 ? `${offerCount} teklif` : "Henüz teklif yok";
  const reasons = matchReasons && matchReasons.length > 0 ? matchReasons.slice(0, 3) : matchReason ? [matchReason] : [];
  const badges =
    isFresh || isUrgent || isFeatured ? (
      <>
        {isFresh ? <span className="talepo-beacon-unread-chip">Yeni</span> : null}
        {isUrgent ? (
          <CoverBadge tone="amber">
            <Zap className="h-3 w-3" />
            Acil
          </CoverBadge>
        ) : null}
        {isFeatured ? (
          <CoverBadge tone="neutral">
            <Sparkles className="h-3 w-3" />
            Öne çıkan
          </CoverBadge>
        ) : null}
      </>
    ) : null;

  return (
    <Link href={href} className="group flex flex-col gap-3 rounded-2xl outline-offset-4" data-testid="explore-request-card">
      <RequestCoverMedia
        title={title}
        categoryName={categoryName}
        categorySlug={categorySlug}
        city={city}
        district={district}
        coverImageUrl={coverImageUrl}
        budgetLabel={budgetLabel}
        badges={badges}
      />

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
                Uyum puanı · {Math.round(matchScore)}/100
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
