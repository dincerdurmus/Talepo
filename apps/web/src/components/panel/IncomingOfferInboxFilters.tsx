"use client";

import { Archive } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { OfferInboxFilterRail } from "@/components/panel/offer-inbox/OfferInboxFilterRail";
import { offerInboxFilterChipClass } from "@/components/panel/offer-inbox/offerInboxFilterStyles";
import {
  INCOMING_OFFER_INBOX_EMPTY,
  INCOMING_OFFER_INBOX_FILTERS,
  INCOMING_OFFER_INBOX_LABELS,
  buildIncomingOffersInboxPath,
  type IncomingOfferInboxFilter,
} from "@/lib/offer/incoming-offer-inbox";

export function IncomingOfferInboxFilters({
  active,
  counts,
  archiveView = false,
  archiveCount = 0,
}: {
  active: IncomingOfferInboxFilter;
  counts: Record<IncomingOfferInboxFilter, number>;
  archiveView?: boolean;
  archiveCount?: number;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const node = scroller?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!scroller || !node) return;
    const rail = scroller.getBoundingClientRect();
    const tab = node.getBoundingClientRect();
    if (tab.left >= rail.left && tab.right <= rail.right) return;
    node.scrollIntoView({
      inline: "nearest",
      block: "nearest",
    });
  }, [active, archiveView]);

  return (
    <OfferInboxFilterRail
      ariaLabel="Gelen teklif durumu filtreleri"
      scrollerRef={scrollerRef}
    >
      {INCOMING_OFFER_INBOX_FILTERS.map((filter) => {
        const selected = !archiveView && filter === active;
        return (
          <Link
            key={filter}
            prefetch={false}
            href={buildIncomingOffersInboxPath({ filter, archiveView: false })}
            role="tab"
            aria-selected={selected}
            data-inbox-filter={filter}
            className={offerInboxFilterChipClass(selected)}
          >
            <span>{INCOMING_OFFER_INBOX_LABELS[filter]}</span>
            <span>{counts[filter]}</span>
          </Link>
        );
      })}
      <Link
        prefetch={false}
        href={buildIncomingOffersInboxPath({
          filter: "all",
          archiveView: true,
        })}
        role="tab"
        aria-selected={archiveView}
        data-inbox-filter="archive"
        className={offerInboxFilterChipClass(archiveView)}
      >
        <Archive size={16} strokeWidth={1.5} aria-hidden />
        <span>Arşiv</span>
        <span>{archiveCount}</span>
      </Link>
    </OfferInboxFilterRail>
  );
}

export function IncomingOfferInboxEmpty({
  filter,
  archiveView = false,
}: {
  filter: IncomingOfferInboxFilter;
  archiveView?: boolean;
}) {
  return (
    <div className="px-4 py-16 text-center">
      <p className="text-base leading-6 text-[#526e67]">
        {archiveView
          ? "Arşivde teklif yok."
          : INCOMING_OFFER_INBOX_EMPTY[filter]}
      </p>
      <Link
        href={archiveView || filter !== "all" ? "/panel/gelen-teklifler" : "/panel/taleplerim"}
        className="trade-secondary mt-4"
      >
        {archiveView || filter !== "all" ? "Tüm gelen teklifleri göster" : "Taleplerime git"}
      </Link>
    </div>
  );
}
