"use client";

import type { ReactNode, Ref } from "react";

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
  return (
    <div className={OFFER_INBOX_FILTER_RAIL_CLASS}>
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={event => {
          if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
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
    </div>
  );
}
