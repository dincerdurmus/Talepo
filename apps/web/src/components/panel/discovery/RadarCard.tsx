import Link from "next/link";
import { ArrowUpRight, Bookmark, LoaderCircle } from "lucide-react";

import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import type { OpportunityFeedItem } from "@/server/monetization/opportunities-feed";

type RadarCardProps = {
  item: OpportunityFeedItem;
  signal: NonNullable<OpportunityFeedItem["radar"]>;
  featured: boolean;
  detailHref: string | null;
  freshness: string;
  onWatchlistToggle?: (requestId: string, add: boolean) => void;
  saving: boolean;
  saveError: string | null;
};

export function RadarCard({
  item,
  signal,
  featured,
  detailHref,
  freshness,
  onWatchlistToggle,
  saving,
  saveError,
}: RadarCardProps) {
  const offered = item.alreadyOffered || signal.alreadyOffered;
  const saveLabel = item.isWatchlisted ? "Kayıttan kaldır" : "Kaydet";
  const count = `${signal.eligibleOfferCount} teklif`;
  const location = [item.city, item.district && !item.city?.includes(item.district) && item.district]
    .filter(Boolean)
    .join(" · ");
  const budget = item.budgetLabel?.startsWith("₺")
    ? `${item.budgetLabel.replaceAll("₺", "")} TL`
    : item.budgetLabel;

  return (
    <article
      className={`tp-radar-card${featured ? " tp-radar-hero" : ""}`}
      aria-label={item.title}
    >
      <RequestGeoCover
        city={item.city}
        district={item.district}
        categorySlug={item.categorySlug}
        coverImageUrl={item.coverImageUrl}
        title={item.title}
        animated
        labelAtSignal={false}
        eager={featured}
        className="tp-radar-cover"
      />

      <div className="tp-radar-copy">
        <p className="tp-radar-signal">
          {signal.reason}
          <span className={featured ? undefined : "sr-only"}> · {signal.label}</span>
          {!featured && Boolean(signal.recentOfferCount) && (
            <span className="tp-radar-total"> · Toplam {signal.eligibleOfferCount}</span>
          )}
        </p>
        <h2 title={item.categoryName}>{item.title}</h2>
        <p className="tp-radar-meta">
          <span className="sr-only">{item.categoryName} · </span>
          <span className="tp-radar-time">
            {[item.city, signal.recentOfferCount && count, freshness].filter(Boolean).join(" · ")}
          </span>
          {!featured && <span className="tp-radar-location">{location || freshness}</span>}
        </p>
        {(item.isUrgent || offered) && (
          <p className="tp-radar-status">
            {[item.isUrgent && "Acil", offered && "Teklif verdiniz"].filter(Boolean).join(" · ")}
          </p>
        )}

        <div className="tp-radar-foot">
          <p className="tp-radar-price">
            {featured && budget && <span>Bütçe</span>}
            {budget ?? <small>Bütçe belirtilmedi</small>}
          </p>
          {detailHref && (
            <Link href={detailHref} className="tp-radar-link" aria-label={`Talebi incele – ${item.title}`}>
              <span>Talebi incele</span>
              <ArrowUpRight size={18} strokeWidth={1.6} aria-hidden />
            </Link>
          )}
        </div>
        {saveError && <p role="alert">{saveError}</p>}
      </div>

      {onWatchlistToggle && (
        <button
          className="tp-radar-save"
          type="button"
          disabled={saving}
          title={saveLabel}
          aria-label={`${saveLabel} – ${item.title}`}
          aria-pressed={item.isWatchlisted}
          onClick={() => onWatchlistToggle(item.requestId, !item.isWatchlisted)}
        >
          {saving ? (
            <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <Bookmark size={18} fill={item.isWatchlisted ? "currentColor" : "none"} aria-hidden />
          )}
        </button>
      )}
    </article>
  );
}
