import Link from "next/link";

import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { currentPendingNegotiation } from "@/lib/offer/outgoing-offer-inbox";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import type { OfferNegotiationDto } from "@/lib/offer/offer-negotiation";
import { OutgoingStatus, OutgoingTurn, type OutgoingOfferTableRow } from "./OutgoingOfferTable";

type Cover = {
  city: string | null;
  district: string | null;
  categorySlug: string;
  coverImageUrl: string | null;
};

const columns = "grid min-w-0 items-center gap-3 min-[901px]:grid-cols-[minmax(0,1fr)_18%_21%]";

export function OutgoingListHeader() {
  return (
    <span className={columns}>
      <span>Talep</span>
      <span>Durum</span>
      <span className="text-right">Teklifim</span>
    </span>
  );
}

export function OutgoingListRow({ row, cover }: { row: OutgoingOfferTableRow; cover: Cover }) {
  return (
    <span className={`${columns} text-[14px] text-[#486460] [overflow-wrap:anywhere]`}>
      <span className="flex min-w-0 items-center gap-3.5">
        <span aria-hidden className="relative aspect-[4/3] w-[clamp(80px,25vw,108px)] shrink-0 overflow-hidden rounded-xl min-[901px]:w-[clamp(88px,8vw,118px)]">
          <RequestGeoCover {...cover} thumb title={row.title} />
          {row.unread ? (
            <span className="absolute right-1.5 bottom-1.5 size-2 rounded-full bg-[#80f2d7] ring-2 ring-[#102c2a]" />
          ) : null}
        </span>
        <span className="grid min-w-0 gap-1">
          <span className="line-clamp-2 text-[15px] leading-snug tracking-[-.02em] text-[#102c2a] min-[901px]:text-[17px]">
            {row.unread && <span className="sr-only">Okunmadı · </span>}{row.title}
          </span>
          <span className="text-[13px]">
            <span className="min-[901px]:hidden"><OutgoingStatus row={row} /></span>
            <span className="max-[900px]:hidden">{cover.city || "Türkiye"}</span>
            {" · "}{row.sentLabel}
          </span>
          <span className="text-[13px]"><OutgoingTurn row={row} /></span>
        </span>
      </span>
      <span className="max-[900px]:hidden"><OutgoingStatus row={row} /></span>
      <span className="text-right text-[16px] tracking-[-.02em] text-[#102c2a] tabular-nums max-[900px]:hidden">{row.amountLabel}</span>
    </span>
  );
}

export function OutgoingOfferPreview({
  row, cover, deliveryDays, negotiations, published, closedReason,
}: {
  row: OutgoingOfferTableRow;
  cover: Cover;
  deliveryDays: number | null;
  negotiations: OfferNegotiationDto[];
  published: boolean;
  closedReason: string | null;
}) {
  const pending = row.bucket === "negotiating" ? currentPendingNegotiation(negotiations) : null;
  const agreed = row.bucket === "accepted" || row.cancelled
    ? negotiations.find(n => n.status === "ACCEPTED") : null;
  const comparison = pending || agreed;
  const delivery = deliveryDays == null ? null :
    (cover.categorySlug === "real-estate" ? "Yanıt süresi" : "Teslimat") + " · " + deliveryDays + " gün";

  return (
    <article className="grid min-w-0 gap-4 text-[14px] text-[#486460] [overflow-wrap:anywhere]" id={`teklif-${row.id}`}>
      <div className="relative aspect-[1.85] overflow-hidden rounded-xl max-[900px]:hidden">
        <RequestGeoCover {...cover} title={row.title} animated eager />
      </div>
      <div className="grid gap-1.5 max-[900px]:hidden">
        <OutgoingStatus row={row} />
        <h2 className="text-[24px] leading-tight font-[390] tracking-[-.035em] text-[#102c2a]">{row.title}</h2>
        <p>{row.meta}</p>
      </div>
      <dl className="grid gap-3 border-t border-[#dde7e4] pt-4 tabular-nums">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <dt>{comparison ? "İlk teklifiniz" : "Teklifiniz"}</dt>
          <dd className="text-[16px] text-[#102c2a]">{row.amountLabel}</dd>
        </div>
        {comparison ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt>{agreed ? "Anlaşma tutarı" : pending?.proposedBySide === "BUYER" ? "Alıcının karşı teklifi" : "Son karşı teklifiniz"}</dt>
            <dd className="text-[23px] tracking-[-.035em] text-[#007869]">
              {formatOfferMoney(comparison.amount, comparison.currency)}
            </dd>
          </div>
        ) : null}
      </dl>
      {delivery && <p>{delivery}</p>}
      {closedReason || !published ? (
        <p>{closedReason || "Talep yayında değil."}</p>
      ) : row.actionRequired ? <p className="hidden text-[#96420e] min-[901px]:block">Yanıtınız bekleniyor</p> : null}
      <Link className="trade-primary w-full" href={row.href + "&ayrinti=1"} prefetch={false}>
        {pending ? "Pazarlığı aç" : "Teklif ayrıntılarını aç"}
      </Link>
      {row.conversationHref && (
        <Link className="trade-secondary" href={row.conversationHref} prefetch={false}>
          {row.cancelled ? "Yazışmayı gör" : "Mesajlara git"}
        </Link>
      )}
    </article>
  );
}
