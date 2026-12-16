"use client";

import { useId, useRef, useState, type ReactNode, type Ref } from "react";
import { SlidersHorizontal, X } from "lucide-react";

import {
  OFFER_INBOX_FILTER_RAIL_CLASS,
  OFFER_INBOX_FILTER_SCROLLER_CLASS,
} from "@/components/panel/offer-inbox/offerInboxFilterStyles";

export function OfferInboxFilterRail({
  ariaLabel,
  scrollerRef,
  children,
}: {
  ariaLabel: string;
  scrollerRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <div
      className={OFFER_INBOX_FILTER_RAIL_CLASS}
      data-expanded={expanded}
      onKeyDown={event => {
        if (expanded && event.key === "Escape") {
          setExpanded(false);
          toggle.current?.focus();
        }
      }}
    >
      <div
        ref={scrollerRef}
        id={id}
        onClick={() => setExpanded(false)}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={event => {
          if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')).filter(tab => tab.getClientRects().length);
          const current = tabs.indexOf(document.activeElement as HTMLElement);
          if (current < 0) return;
          const target = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
            : event.key === "ArrowRight" ? (current + 1) % tabs.length
            : event.key === "ArrowLeft" ? (current + tabs.length - 1) % tabs.length : -1;
          if (target < 0) return;
          event.preventDefault();
          tabs[target].focus({ preventScroll: true });
          tabs[target].scrollIntoView({ block: "nearest", inline: "nearest" });
        }}
        className={OFFER_INBOX_FILTER_SCROLLER_CLASS}
      >
        {children}
      </div>
      <button
        ref={toggle}
        type="button"
        className="trade-rail-toggle"
        aria-expanded={expanded}
        aria-controls={id}
        aria-label={expanded ? "Filtreleri daralt" : "Tüm filtreleri göster"}
        onClick={() => setExpanded(value => !value)}
      >
        {expanded ? <X size={18} /> : <SlidersHorizontal size={18} />}
      </button>
    </div>
  );
}
