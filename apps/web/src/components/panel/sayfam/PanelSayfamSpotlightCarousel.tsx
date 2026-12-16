"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import {
  SAYFAM_CAROUSEL_INTERVAL_MS,
  shouldShowSayfamCarouselControls,
} from "@/lib/panel/sayfam-focus";
import type { SayfamFocusItem } from "@/lib/panel/sayfam-home-types";
import { RequestThumb } from "./SayfamSummary";

const PAGE_SIZE = 3;

function requestAction(item: SayfamFocusItem) {
  if (item.href.startsWith("/panel/mesajlar/")) return "Mesajı aç";
  if (item.href.startsWith("/panel/taleplerim/")) return "Talebi gör";
  if (item.kind === "negotiating" || item.kind === "waiting_counterparty") return "Pazarlığı gör";
  return "Teklifleri incele";
}

function SpotlightSlide({ item }: { item: SayfamFocusItem }) {
  return (
    <>
      <RequestThumb item={item} />
      <span className="sf-taskInfo">
        <span className="sf-taskLabel" data-status={item.kind}>
          <i aria-hidden />{item.statusLabel}
        </span>
        <span className="sf-taskTitle">{item.title}</span>
        <span className="sf-taskMeta">
          {item.city && <>{item.city}<i aria-hidden /></>}
          {item.totalOffers ? `${item.totalOffers} teklif` : item.detailLabel || "Henüz teklif yok"}
        </span>
      </span>
      <span className="sf-taskDo">{requestAction(item)} <ArrowRight size={16} aria-hidden /></span>
    </>
  );
}

export function PanelSayfamSpotlightCarousel({
  items,
}: {
  items: SayfamFocusItem[];
}) {
  const count = Math.ceil(items.length / PAGE_SIZE);
  const showControls = shouldShowSayfamCarouselControls(count);
  const labelId = useId();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);

  const bumpResume = useCallback(() => {
    setResumeKey((current) => current + 1);
  }, []);
  const skipClickRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
  } | null>(null);

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  const activeIndex = count > 0 ? ((index % count) + count) % count : 0;
  const goNext = useCallback(() => goTo(activeIndex + 1), [goTo, activeIndex]);
  const goPrev = useCallback(() => goTo(activeIndex - 1), [goTo, activeIndex]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (!playing || paused || hidden || reduceMotion || !showControls) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % count);
    }, SAYFAM_CAROUSEL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [playing, paused, hidden, reduceMotion, showControls, count, resumeKey]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    skipClickRef.current = false;
    if (!showControls || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
    };
  };

  const endPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) < 48) return;
    window.setTimeout(() => { skipClickRef.current = false; }, 350);
    skipClickRef.current = true;
    bumpResume();
    if (dx < 0) goNext();
    else goPrev();
  };

  const onSlideClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!skipClickRef.current) return;
    event.preventDefault();
    skipClickRef.current = false;
  };

  if (count === 0) {
    return (
      <form action="/talep" method="get" className="sf-empty">
        <label htmlFor="sayfam-query">Ne arıyorsunuz?</label>
        <textarea id="sayfam-query" name="query" rows={3} maxLength={2000} required
          placeholder="İhtiyacınızı bir cümleyle yazın." />
        <button type="submit" className="sf-more">
          İlk talebinizi oluşturun <ArrowRight size={16} aria-hidden />
        </button>
      </form>
    );
  }

  return (
    <div
      className="sf-list"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <div
        className="sf-viewport"
        role="region"
        aria-roledescription={showControls ? "carousel" : undefined}
        aria-labelledby={labelId}
        tabIndex={showControls ? 0 : undefined}
        onKeyDown={(event) => {
          if (!showControls) return;
          if (event.key === "ArrowRight") {
            event.preventDefault();
            bumpResume();
            goNext();
          }
          if (event.key === "ArrowLeft") {
            event.preventDefault();
            bumpResume();
            goPrev();
          }
        }}
        onPointerDown={onPointerDown}
        onPointerUp={endPointer}
        onPointerCancel={() => { dragRef.current = null; }}
      >
        <p id={labelId} className="sr-only">Aktif taleplerim</p>
        <div className="sf-track" style={{ transform: `translateX(-${activeIndex * 100}%)` }}>
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="sf-page" inert={i !== activeIndex}>
              {items.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE).map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="sf-taskRow"
                  prefetch={false}
                  title={item.detailLabel}
                  onClick={onSlideClick}
                >
                  <SpotlightSlide item={item} />
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>

      {showControls && (
        <div className="sf-pagination">
          <button type="button" aria-label="Önceki talepler" onClick={() => { bumpResume(); goPrev(); }}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <span aria-live={playing ? "off" : "polite"}>{activeIndex + 1} / {count}</span>
          {!reduceMotion && (
            <button type="button" aria-pressed={playing} onClick={() => setPlaying(!playing)}>
              {playing ? "Durdur" : "Otomatik geçiş"}
            </button>
          )}
          <button type="button" aria-label="Sonraki talepler" onClick={() => { bumpResume(); goNext(); }}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
