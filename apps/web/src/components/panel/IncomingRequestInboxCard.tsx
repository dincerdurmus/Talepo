import { Columns2 } from "lucide-react";
import Link from "next/link";

import { RequestCoverMedia } from "@/components/visuals/RequestCoverMedia";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import {
  buildIncomingRequestWorkspacePath,
  type IncomingOfferInboxFilter,
} from "@/lib/offer/incoming-offer-inbox";
import type { IncomingRequestGroup } from "@/lib/offer/incoming-request-inbox";
import { resolveOfferCardStatusHeader } from "@/lib/offer/offer-card-status";
import { formatOfferDecisionPrice, resolveOfferDecisionAmount } from "@/lib/offer/offer-compare-rail";

function counts(group: IncomingRequestGroup) {
  return [
    `${group.totalOffers} teklif`,
    group.unreadCount ? `${group.unreadCount} yeni` : null,
  ].filter(Boolean).join(" · ");
}

export function IncomingRequestRow({ group }: { group: IncomingRequestGroup }) {
  const { request, unreadCount, priceRangeLabel } = group;
  const status = group.actionRequiredCount
    ? "Yanıtınız bekleniyor"
    : group.negotiatingCount ? "Pazarlıkta" : group.newCount ? "Yeni teklif" : "Sonuçlandı";
  const tone = group.actionRequiredCount
    ? "text-[#924710]"
    : group.negotiatingCount || unreadCount ? "text-[#007869]" : "text-[#526e67]";

  return (
    <span className="flex w-full min-w-0 items-center gap-3 min-[901px]:gap-4" title={group.lastActivityLabel}>
      <span aria-hidden className="block aspect-4/3 w-[clamp(80px,25vw,108px)] shrink-0 overflow-hidden rounded-xl min-[901px]:w-[clamp(100px,10vw,140px)]">
        <RequestGeoCover
          thumb
          title={request.title}
          city={request.city}
          district={request.district}
          categorySlug={request.categorySlug}
          coverImageUrl={request.coverImageUrl}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] leading-snug text-[#526e67] [overflow-wrap:anywhere]">
        <span className="line-clamp-2 text-[15px] tracking-[-.018em] text-[#102c2a] min-[901px]:text-lg">
          {request.title}
        </span>
        <span className="max-[901px]:hidden">
          {[`${group.totalOffers} teklif`, request.city].filter(Boolean).join(" · ")}
        </span>
        <span className={tone}>
          <span className="max-[901px]:hidden">
            {unreadCount > 0 ? `${unreadCount} yeni · ` : ""}{status}
          </span>
          <span className="min-[901px]:hidden">{counts(group)}{(!unreadCount || group.actionRequiredCount > 0) && ` · ${status}`}</span>
        </span>
        <span className="tabular-nums min-[901px]:hidden">{priceRangeLabel}</span>
        <span className="sr-only">{group.lastActivityLabel}</span>
      </span>
      <span className="max-w-[37%] text-right text-base text-[#102c2a] tabular-nums tracking-tight [overflow-wrap:anywhere] max-[901px]:hidden">
        {priceRangeLabel ?? "Ayrıntılarda"}
      </span>
    </span>
  );
}

export function IncomingRequestInboxCard({
  group,
  filter,
  archiveView = false,
  sellerNames,
  unreadOfferIds,
}: {
  group: IncomingRequestGroup;
  filter: IncomingOfferInboxFilter;
  archiveView?: boolean;
  sellerNames: ReadonlyMap<string, string>;
  unreadOfferIds: ReadonlySet<string>;
}) {
  const { request } = group;
  // The workspace compares only submitted and viewed offers, including negotiations.
  const canCompare = group.newCount + group.negotiatingCount >= 2;
  const path = { requestId: request.id, filter, archiveView };
  const href = buildIncomingRequestWorkspacePath({ ...path, compare: canCompare });
  const preview = group.offers.slice(0, 3);
  const responseTime = request.categorySlug === "real-estate";

  return (
    <article
      className={archiveView ? "flex min-w-0 flex-col rounded-[20px] border border-[#dde7e4] bg-white p-4" : "min-w-0"}
      data-testid="incoming-request-card"
    >
      <div className={archiveView ? "" : "max-[901px]:hidden"}>
        <RequestCoverMedia
          geo
          className="aspect-[2.36]!"
          title={group.request.title}
          categorySlug={group.request.categorySlug}
          city={group.request.city}
          district={group.request.district ?? null}
          coverImageUrl={group.request.coverImageUrl}
        />
        <h2 className="mt-3 text-[clamp(20px,1.75vw,25px)] leading-tight font-[380] tracking-[-.035em] [overflow-wrap:anywhere]">
          <Link
            href={buildIncomingRequestWorkspacePath(path)}
            prefetch={false}
            className="hover:text-[#007869] focus-visible:outline-2 focus-visible:outline-[#007869]"
          >
            {request.title}
          </Link>
        </h2>
        <p className="mt-1.5 mb-3 text-sm text-[#526e67]">
          {counts(group)}{request.budgetLabel ? ` · Bütçe ${request.budgetLabel}` : ""}
        </p>
      </div>
      <ul className="mb-3 divide-y divide-[#dde7e4] border-t border-[#dde7e4]">
        {preview.map((offer) => {
          const amount = resolveOfferDecisionAmount(offer);
          const isUnread = unreadOfferIds.has(offer.id);
          const status = resolveOfferCardStatusHeader("buyer", offer, { isUnread });
          return (
            <li key={offer.id}>
              <Link
                prefetch={false}
                href={buildIncomingRequestWorkspacePath({ ...path, teklif: offer.id })}
                className="grid min-h-16 grid-cols-2 items-center gap-3 rounded-md py-3 text-[15px] tracking-[-.01em] [overflow-wrap:anywhere] transition-colors hover:bg-[#f4f8f7] focus-visible:outline-2 focus-visible:outline-[#007869] min-[901px]:min-h-20 min-[901px]:text-base"
              >
                <span>
                  {sellerNames.get(offer.id)}
                  <span className="mt-0.5 block text-[13px] text-[#526e67]">
                    {offer.deliveryDays == null
                      ? responseTime ? "Yanıt süresi belirtilmedi" : "Teslim süresi belirtilmedi"
                      : responseTime ? `${offer.deliveryDays} günde yanıt` : `${offer.deliveryDays} gün`}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  {formatOfferDecisionPrice(amount, offer.currency)}
                  <span className={`mt-0.5 block text-[13px] ${status === "Yanıtınız bekleniyor" ? "text-[#924710]" : "text-[#007869]"}`}>
                    {status === "Satıcının yanıtı bekleniyor" ? "Son öneriniz" : status}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link href={href} prefetch={false} className="trade-primary mt-auto w-full">
        {canCompare && <Columns2 size={16} strokeWidth={1.5} aria-hidden />}
        {canCompare ? "Teklifleri karşılaştır" : "Teklifleri incele"}
      </Link>
    </article>
  );
}
