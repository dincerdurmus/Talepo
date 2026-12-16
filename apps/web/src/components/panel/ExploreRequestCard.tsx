"use client";

import { ArrowLeft, ArrowRight, ChevronRight, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";

type ExploreRequestCardProps = {
  id: string;
  href: string;
  offerHref: string | null;
  title: string;
  categoryName: string;
  categorySlug: string;
  city: string | null;
  district: string | null;
  coverImageUrl: string | null;
  description: string;
  budget: string;
  offerCount: number;
  timeLabel: string;
  isUrgent: boolean;
  isFeatured: boolean;
  isFresh: boolean;
  matchReason?: string | null;
  matchReasons?: string[] | null;
  matchScore?: number | null;
  fitReason?: string | null;
};

const Selection = createContext<{
  selected: string;
  choose: (id: string) => void;
  detail: boolean;
} | null>(null);

export function ExploreResults({ ids, children }: { ids: string[]; children: ReactNode }) {
  const [selection, setSelection] = useState("");
  const [reading, setReading] = useState(false);
  const top = useRef(0);
  const backButton = useRef<HTMLButtonElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const selected = ids.includes(selection) ? selection : ids[0];

  function back() {
    setReading(false);
    requestAnimationFrame(() => {
      window.scrollTo({ top: top.current, behavior: "instant" });
      rows.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true });
    });
  }

  function choose(id: string) {
    setSelection(id);
    if (window.matchMedia("(max-width: 930px)").matches) {
      top.current = window.scrollY;
      setReading(true);
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "instant" });
        backButton.current?.focus({ preventScroll: true });
      });
    }
  }

  useEffect(() => {
    if (!reading) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) back();
    };
    const mq = window.matchMedia("(max-width: 930px)");
    const resize = () => setReading(false);
    mq.addEventListener("change", resize);
    window.addEventListener("keydown", onKey);
    return () => {
      mq.removeEventListener("change", resize);
      window.removeEventListener("keydown", onKey);
    };
  }, [reading]);

  return (
    <div className="tp-discover-grid" data-reading={reading}>
      <div className="tp-discover-rows" ref={rows}>
        <div className="tp-discover-rowhead" aria-hidden>
          <span>Talep</span><span>Bütçe</span><span>Teklif</span>
        </div>
        <Selection.Provider value={{ selected, choose, detail: false }}>{children}</Selection.Provider>
      </div>
      <div className="tp-discover-pane">
        <button type="button" ref={backButton} onClick={back} className="tp-discover-back">
          <ArrowLeft size={18} /> Taleplere dön
        </button>
        <div aria-live="polite" aria-atomic="true">
          <Selection.Provider value={{ selected, choose, detail: true }}>{children}</Selection.Provider>
        </div>
      </div>
    </div>
  );
}

export function ExploreRequestCard({
  id, href, offerHref, title, categoryName, categorySlug, city, district, coverImageUrl, description,
  budget, offerCount, timeLabel, isUrgent, isFeatured, isFresh, matchReason, matchReasons,
  matchScore, fitReason,
}: ExploreRequestCardProps) {
  const context = useContext(Selection);
  if (!context) return null;
  const chosen = id === context.selected;
  if (context.detail && !chosen) return null;
  const badges = (
    <>
      {isUrgent && <span className="tp-discover-urgent">Acil</span>}
      {isFeatured && <span className="tp-discover-badge">Öne çıkan</span>}
      {isFresh && <span className="tp-discover-badge">Yeni</span>}
    </>
  );
  const cover = (
    <RequestGeoCover title={title} categorySlug={categorySlug} city={city}
      district={district} coverImageUrl={coverImageUrl} thumb={!context.detail}
      animated={context.detail} eager={context.detail} />
  );

  if (!context.detail) {
    return (
      <Link href={href} prefetch={false} className="tp-discover-row"
        data-testid="explore-request-card" aria-current={chosen ? "true" : undefined}
        aria-controls="explore-detail"
        onClick={event => {
          if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          context.choose(id);
        }}>
        <span className="tp-discover-thumb">{cover}</span>
        <span className="tp-discover-copy">
          <span>{badges}{title}</span>
          <small>{city && <>{city}<span>·</span></>}{timeLabel}</small>
        </span>
        <span className="tp-discover-price">{budget}</span>
        <span className="tp-discover-offers">{offerCount}<span> teklif</span></span>
        <ChevronRight size={17} className="tp-discover-arrow" />
      </Link>
    );
  }

  const reasons = matchReasons?.length ? matchReasons.slice(0, 3) : matchReason ? [matchReason] : [];
  const location = [district, city].filter(Boolean).join(", ");
  return (
    <article className="tp-discover-detail" id="explore-detail" aria-labelledby="explore-title">
      <Link href={href} prefetch={false} className="tp-discover-cover" aria-label={`${title} ayrıntıları`}>
        {cover}
      </Link>
      <div className="tp-discover-summary">
        <div className="tp-discover-category">{categoryName} {badges}</div>
        <h2 id="explore-title"><Link href={href} prefetch={false}>{title}</Link></h2>
        <div className="tp-discover-location">
          {location && <><span><MapPin size={16} />{location}</span> · </>}
          <span>{offerCount ? `${offerCount} teklif` : "Henüz teklif yok"}</span> · <span>{timeLabel}</span>
        </div>
        {description && <p>{description}</p>}
        {fitReason && <div className="tp-discover-fit" data-testid="smart-fit-reason"><Sparkles size={14} /> {fitReason}</div>}
        {(Boolean(matchScore) || reasons.length > 0) && (
          <div className="tp-discover-fit">
            {typeof matchScore === "number" && matchScore > 0 && <span>Uyum puanı · {Math.round(matchScore)}/100</span>}
            {reasons.join(" · ")}
          </div>
        )}
        {offerHref && <Link className="tp-discover-more" href={href} prefetch={false}>Talebin tamamı <ArrowRight size={15} /></Link>}
        <div className="tp-discover-sum">
          <span><small>Bütçe</small>{budget}</span>
          <Link href={offerHref ?? href} prefetch={false}>
            {offerHref ? "Teklif ver" : "Talebi incele"} <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    </article>
  );
}
