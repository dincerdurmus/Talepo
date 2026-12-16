import Link from "next/link";
import { outgoingListHref } from "@/lib/offer/offer-navigation";

import { OfferInboxFilterRail } from "@/components/panel/offer-inbox/OfferInboxFilterRail";
import { offerInboxFilterChipClass } from "@/components/panel/offer-inbox/offerInboxFilterStyles";
import {
  OUTGOING_OFFER_INBOX_EMPTY,
  OUTGOING_OFFER_INBOX_FILTERS,
  OUTGOING_OFFER_INBOX_LABELS,
  type OutgoingOfferInboxFilter,
} from "@/lib/offer/outgoing-offer-inbox";

export function OutgoingOfferInboxFilters({
  active,
  counts,
  cards = false,
  archiveView = false,
  archiveCount = 0,
}: {
  active: OutgoingOfferInboxFilter;
  counts: Record<OutgoingOfferInboxFilter, number>;
  cards?: boolean;
  archiveView?: boolean;
  archiveCount?: number;
}) {
  return (
    <OfferInboxFilterRail ariaLabel="Teklif durumu filtreleri">
      {OUTGOING_OFFER_INBOX_FILTERS.map((filter) => {
        const selected = !archiveView && filter === active;
        const href = outgoingListHref(filter, false, cards);
        return (
          <Link
            key={filter}
            href={href}
            role="tab"
            aria-selected={selected}
            data-inbox-filter={filter}
            className={offerInboxFilterChipClass(selected)}
          >
            <span>{OUTGOING_OFFER_INBOX_LABELS[filter]}</span>
            <span>
              {counts[filter]}
            </span>
          </Link>
        );
      })}
      <Link
        href={outgoingListHref("all", true, cards)}
        role="tab"
        aria-selected={archiveView}
        data-inbox-filter="archive"
        className={offerInboxFilterChipClass(archiveView)}
      >
        <span>Arşiv</span>
        <span>
          {archiveCount}
        </span>
      </Link>
    </OfferInboxFilterRail>
  );
}

export function OutgoingOfferInboxEmpty({
  filter,
  archiveView = false,
}: {
  filter: OutgoingOfferInboxFilter;
  archiveView?: boolean;
}) {
  return (
    <div className="px-4 py-16 text-center">
      <p className="text-base leading-6 text-[#526e67]">
        {archiveView
          ? "Arşivde teklif yok."
          : OUTGOING_OFFER_INBOX_EMPTY[filter]}
      </p>
      <Link
        href={archiveView || filter !== "all" ? "/panel/teklifler" : "/panel/talepler"}
        className="trade-secondary mt-4"
      >
        {archiveView || filter !== "all" ? "Tüm tekliflerimi göster" : "Talepleri keşfet"}
      </Link>
    </div>
  );
}
