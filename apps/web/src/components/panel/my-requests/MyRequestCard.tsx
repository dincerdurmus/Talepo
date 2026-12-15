import { ExtendRequestControl } from "@/components/panel/my-requests/ExtendRequestControl";
import Link from "next/link";

import { MyRequestOverflowMenu } from "@/components/panel/my-requests/MyRequestOverflowMenu";
import { CoverBadge, RequestCoverMedia } from "@/components/visuals/RequestCoverMedia";
import type { MyRequestCardModel } from "@/lib/panel/my-requests-surface";

export function MyRequestCard({ request }: { request: MyRequestCardModel }) {
  const offerLabel =
    request.offerCount === 0
      ? null
      : request.offerCount === 1
        ? "1 teklif"
        : `${request.offerCount} teklif`;
  const newOfferLabel =
    request.newCount <= 0
      ? null
      : request.newCount === 1
        ? "1 yeni teklif"
        : `${request.newCount} yeni teklif`;
  const actionLabel =
    request.actionRequiredCount > 0 ? "Yanıt bekleniyor" : null;
  const showOverflow =
    request.canEdit ||
    request.canDelete ||
    request.canCloneAsDraft ||
    request.primaryCta.kind !== "view";

  const muted = request.lifecycle === "concluded" || request.lifecycle === "expired";
  const statusTone =
    request.newCount > 0 ? "teal" : request.actionRequiredCount > 0 ? "amber" : "neutral";
  const statusChip = newOfferLabel ?? actionLabel ?? request.statusLabel;

  /* Kart "Keşfet akışı" tasarımında (kurucu onayı, 2026-12-06): büyük konum görseli, sağ üstte
     talebin durumu; altında sonraki adım, son hareket ve işlemler. */
  return (
    <article
      className="flex min-w-0 flex-col gap-3"
      data-lifecycle={request.lifecycle}
      data-testid="my-request-card"
    >
      <Link
        href={request.viewHref}
        className="group flex min-w-0 flex-col gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f1f1d]/30"
      >
        <RequestCoverMedia
          title={request.title}
          categoryName={request.categoryName}
          categorySlug={request.categorySlug}
          city={request.city}
          district={request.district}
          coverImageUrl={request.coverImageUrl}
          budgetLabel={request.budgetLabel}
          muted={muted}
          badges={
            <>
              <CoverBadge tone={statusTone}>
                <span data-testid="my-request-status">{statusChip}</span>
              </CoverBadge>
              {request.isUrgent ? <CoverBadge tone="amber">Acil</CoverBadge> : null}
            </>
          }
        />
        <div className="flex min-w-0 flex-col gap-0.5 px-0.5">
          <h2 className={`line-clamp-2 text-[16px] font-semibold tracking-[-0.02em] ${muted ? "text-[#0f1f1d]/48" : "text-[#0f1f1d]"}`}>
            {request.title}
          </h2>
          <p className="text-[13.5px] leading-5 text-[#0f1f1d]/70">{request.nextStep}</p>
          <p className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[12.5px] text-[#5b6b68]">
            <span>{request.lastActivityLabel}</span>
            {offerLabel ? <span>{offerLabel}</span> : null}
            {request.hasNegotiationSignal ? <span>Pazarlıkta</span> : null}
            {request.hasMessageSignal && request.lane === "in_progress" ? <span>Mesaj</span> : null}
          </p>
        </div>
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={request.primaryCta.href}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition hover:bg-[#115e59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40"
        >
          {request.primaryCta.label}
        </Link>
        {request.canExtend ? <ExtendRequestControl requestId={request.id} expired={request.status === "EXPIRED"} /> : null}
        {showOverflow ? <MyRequestOverflowMenu request={request} /> : null}
      </div>
    </article>
  );
}
