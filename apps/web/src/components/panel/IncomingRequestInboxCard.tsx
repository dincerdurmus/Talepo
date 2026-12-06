import Link from "next/link";

import { CoverBadge, RequestCoverMedia } from "@/components/visuals/RequestCoverMedia";
import { buildIncomingRequestWorkspacePath } from "@/lib/offer/incoming-offer-inbox";
import type { IncomingOfferInboxFilter } from "@/lib/offer/incoming-offer-inbox";
import type { IncomingRequestGroup } from "@/lib/offer/incoming-request-inbox";

export function IncomingRequestInboxCard({
  group,
  filter,
  archiveView = false,
}: {
  group: IncomingRequestGroup;
  filter: IncomingOfferInboxFilter;
  archiveView?: boolean;
}) {
  const href = buildIncomingRequestWorkspacePath({
    requestId: group.request.id,
    filter,
    archiveView,
  });

  const offerLabel =
    group.totalOffers === 1 ? "1 teklif" : `${group.totalOffers} teklif`;
  const newLabel =
    group.unreadCount <= 0
      ? null
      : group.unreadCount === 1
        ? "1 yeni"
        : `${group.unreadCount} yeni`;
  const actionLabel =
    group.actionRequiredCount > 0 ? "Yanıt bekleniyor" : null;
  const statusLabel = actionLabel
    ? "Yanıt bekleniyor"
    : newLabel
      ? "Yeni teklif"
      : group.negotiatingCount > 0
        ? "Pazarlıkta"
        : "Takip";
  const concluded = group.concludedCount === group.totalOffers && group.totalOffers > 0;
  const countChip = newLabel ? `${offerLabel} · ${newLabel}` : offerLabel;
  const statusTone = actionLabel ? "amber" : newLabel ? "teal" : group.negotiatingCount > 0 ? "amber" : "neutral";
  const summaryLine = group.priceRangeLabel ? `${offerLabel}: ${group.priceRangeLabel}` : offerLabel;

  /* Kart "Keşfet akışı" tasarımında (kurucu onayı, 2026-12-06): büyük konum görseli, sağ üstte
     teklif sayısı ve durum; altında fiyat aralığı ve son hareket. */
  return (
    <article className="flex min-w-0 flex-col gap-3" data-testid="incoming-request-card">
      <Link
        href={href}
        className="group flex min-w-0 flex-col gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f1f1d]/30"
        aria-label={`${group.request.title} talebi için teklifleri incele`}
      >
        <RequestCoverMedia
          title={group.request.title}
          categoryName={group.request.categoryName}
          categorySlug={group.request.categorySlug}
          city={group.request.city}
          district={group.request.district ?? null}
          coverImageUrl={group.request.coverImageUrl}
          budgetLabel={group.request.budgetLabel}
          muted={concluded}
          badges={
            <>
              <CoverBadge tone={newLabel ? "teal" : "neutral"}>{countChip}</CoverBadge>
              {statusLabel !== "Yeni teklif" && statusLabel !== "Takip" ? (
                <CoverBadge tone={statusTone}>{statusLabel}</CoverBadge>
              ) : null}
            </>
          }
        />
        <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <h2 className={`line-clamp-2 text-[16px] font-semibold tracking-[-0.02em] ${concluded ? "text-[#0f1f1d]/48" : "text-[#0f1f1d]"}`}>
            {group.request.title}
          </h2>
          <p className="text-[13.5px] leading-5 text-[#0f1f1d]/70">{summaryLine}</p>
          <p className="text-[12.5px] text-[#5b6b68]">{group.lastActivityLabel}</p>
        </div>
      </Link>
      <Link
        href={href}
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition hover:bg-[#115e59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40"
      >
        Teklifleri incele
      </Link>
    </article>
  );
}
