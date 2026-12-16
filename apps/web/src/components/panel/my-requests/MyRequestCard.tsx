import Link from "next/link";
import type { ReactNode } from "react";

import { ExtendRequestControl } from "@/components/panel/my-requests/ExtendRequestControl";
import { MyRequestOverflowMenu } from "@/components/panel/my-requests/MyRequestOverflowMenu";
import { RequestCoverMedia } from "@/components/visuals/RequestCoverMedia";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import type { MyRequestCardModel } from "@/lib/panel/my-requests-surface";

function rowStatus(request: MyRequestCardModel) {
  if (request.lifecycle === "active" && request.status !== "PENDING_REVIEW" && request.statusLabel !== "Yayında değil") {
    if (request.actionRequiredCount > 0) return "Yanıtınız bekleniyor";
    if (request.newCount > 0) return `${request.newCount} yeni teklif`;
    if (request.hasNegotiationSignal) return "Pazarlıkta";
    if (request.lane === "awaiting_offers" && !request.offerCount) return "Teklif bekleniyor";
  }
  return request.statusLabel;
}

export function MyRequestRow({ request }: { request: MyRequestCardModel }) {
  const time = request.remainingLabel ?? request.lastActivityLabel;
  const status = rowStatus(request);
  const signals = [
    request.isUrgent && "Acil",
    status,
    request.hasNegotiationSignal && status !== "Pazarlıkta" && "Pazarlıkta",
    request.hasMessageSignal && request.lane === "in_progress" && "Mesaj",
  ].filter(Boolean);
  return (
    <span className="my-request-columns">
      <span className="my-request-summary">
        <span className="my-request-thumb" aria-hidden>
          <RequestGeoCover
            title={request.title} city={request.city} district={request.district}
            categorySlug={request.categorySlug} coverImageUrl={request.coverImageUrl} thumb
          />
        </span>
        <span className="grid min-w-0 gap-1">
          <span className="line-clamp-2 text-[clamp(15px,1.35vw,18px)] leading-tight tracking-[-.02em] text-[#102c2a] [overflow-wrap:anywhere]">
            {request.title}
          </span>
          <span className="my-request-meta truncate">
            {[request.categoryName, request.city].filter(Boolean).join(" · ")}
          </span>
          <span data-testid="my-request-status" className={request.actionRequiredCount || request.isUrgent
            ? "text-[#91541b]" : request.hasNegotiationSignal || request.newCount ? "text-[#007869]" : ""}>
            {signals.join(" · ")}
          </span>
          <span className="my-request-mobile">{request.offerCount} teklif · {time}</span>
        </span>
      </span>
      <span className="my-request-meta">{time}</span>
      <span className="my-request-meta text-right tabular-nums text-[#102c2a]">{request.offerCount}</span>
    </span>
  );
}

export function MyRequestCard({ request, archived = false, children }: {
  request: MyRequestCardModel;
  archived?: boolean;
  children?: ReactNode;
}) {
  const showOverflow = request.canEdit || request.canDelete || request.canCloneAsDraft || request.primaryCta.kind !== "view";
  return (
    <article
      className="my-request-detail"
      data-archived={archived}
      data-lifecycle={request.lifecycle}
      data-testid="my-request-card"
    >
      <Link href={request.viewHref} prefetch={false} className="my-request-cover" aria-label={`${request.title} ayrıntıları`}>
        <RequestCoverMedia
          geo
          muted={archived}
          title={request.title}
          categorySlug={request.categorySlug}
          city={request.city}
          district={request.district}
          coverImageUrl={request.coverImageUrl}
        />
      </Link>
      <div className="my-request-copy">
        <p className="text-[#007869]">{request.categoryName}{request.isUrgent && " · Acil"}</p>
        <h2><Link href={request.viewHref} prefetch={false}>{request.title}</Link></h2>
        <p>{[request.locationLabel, request.lastActivityLabel].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="my-request-facts">
        <p className={request.status === "PENDING_REVIEW" || archived ? "mb-3" : "sr-only"}>
          {request.statusLabel} · {request.nextStep}
        </p>
        <dl className="grid gap-3">
          {request.budgetLabel && <div><dt>Bütçe</dt><dd>{request.budgetLabel}</dd></div>}
          <div>
            <dt>Gelen teklifler</dt>
            <dd>
              {request.offerCount} teklif
              {request.newCount > 0 && <span className="text-[#007869]"> · {request.newCount} yeni</span>}
            </dd>
          </div>
        </dl>
      </div>
      <Link href={request.primaryCta.href} prefetch={false} className="trade-primary min-h-11">
        {request.primaryCta.label}
      </Link>
      {showOverflow && <div className="my-request-menu"><MyRequestOverflowMenu request={request} /></div>}
      {request.canExtend && <ExtendRequestControl requestId={request.id} expired={request.status === "EXPIRED"} />}
      {children}
    </article>
  );
}
