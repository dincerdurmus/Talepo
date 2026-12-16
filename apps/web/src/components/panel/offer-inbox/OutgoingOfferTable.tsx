import { ChevronRight } from "lucide-react";
import Link from "next/link";

import type { OutgoingOfferInboxBucket } from "@/lib/offer/outgoing-offer-inbox";

export type OutgoingOfferTableRow = {
  id: string;
  title: string;
  meta: string;
  amountLabel: string;
  sentLabel: string;
  bucket: OutgoingOfferInboxBucket;
  cancelled: boolean;
  unread: boolean;
  href: string;
  actionRequired?: boolean;
  conversationHref?: string | null;
};

const STATUS: Record<OutgoingOfferInboxBucket, string> = {
  sent: "Gönderildi",
  negotiating: "Pazarlıkta",
  accepted: "Kabul edildi",
  rejected: "Reddedildi",
  closed: "Kapandı",
};

export function outgoingOfferBucketLabel(bucket: OutgoingOfferInboxBucket): string {
  return STATUS[bucket];
}

export function OutgoingStatus({ row }: { row: OutgoingOfferTableRow }) {
  const active = row.bucket === "negotiating" || row.bucket === "accepted";
  return (
    <span className={active ? "text-[#007869]" : "text-[#486460]"}>
      {row.cancelled ? "İş iptal edildi" : outgoingOfferBucketLabel(row.bucket)}
    </span>
  );
}

export function OutgoingTurn({ row, link = false }: { row: OutgoingOfferTableRow; link?: boolean }) {
  if (row.conversationHref) {
    const label = row.cancelled ? "Yazışmayı gör" : "Mesajlara git";
    return link ? (
      <Link className="relative inline-flex min-h-11 items-center text-[#007869] hover:underline" href={row.conversationHref} prefetch={false}>
        {label}
      </Link>
    ) : <span className="text-[#007869]">{label}</span>;
  }
  if (row.actionRequired) return <span className="text-[#96420e]">Yanıtınız bekleniyor</span>;
  if (row.bucket === "negotiating") return "Sıra alıcıda";
  if (row.bucket === "sent") return "Alıcıdan yanıt bekleniyor";
  return "Ayrıntıyı gör";
}

function Title({ row }: { row: OutgoingOfferTableRow }) {
  return (
    <Link
      href={row.href}
      prefetch={false}
      className="block text-[16px] leading-snug tracking-[-.02em] text-[#102c2a] after:absolute after:inset-0 hover:text-[#007869] focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[#007869]"
    >
      {row.unread ? (
        <span className="absolute top-6 left-1.5 size-1.5 rounded-full bg-[#007869] md:top-[calc(50%-12px)] md:left-2">
          <span className="sr-only">Okunmadı · </span>
        </span>
      ) : null}
      {row.title}
    </Link>
  );
}

// WebKit does not reliably contain the stretched link inside a native table row.
// Use the same grid for headings and rows, with explicit roles for screen readers.
const rowLayout = "grid grid-cols-[32%_14%_16%_14%_24%] items-center lg:grid-cols-[36%_14%_16%_14%_20%]";

export function OutgoingOfferTable({ rows }: { rows: OutgoingOfferTableRow[] }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-[20px] border border-[#dde7e4] bg-white text-[14px] text-[#486460] tabular-nums [overflow-wrap:anywhere]">
      <ul className="divide-y divide-[#dde7e4] px-4 md:hidden" aria-label="Teklif özetleri">
        {rows.map(row => (
          <li key={row.id} className="relative -mx-4 grid grid-cols-[minmax(0,1fr)_fit-content(47%)] gap-x-2 gap-y-1 px-4 py-4 hover:bg-[#f4f8f7]">
            <Title row={row} />
            <span className="text-right text-[16px] text-[#102c2a]">{row.amountLabel}</span>
            <span className="col-span-2 text-[13px]">{row.meta} · {row.sentLabel}</span>
            <div className="col-span-2 flex min-h-6 flex-wrap items-center gap-x-2 pr-6 text-[13px]">
              <OutgoingStatus row={row} />
              <span aria-hidden>·</span>
              <OutgoingTurn row={row} link />
            </div>
            <ChevronRight aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 text-[#486460]" />
          </li>
        ))}
      </ul>
      <table role="table" aria-label="Tekliflerim" className="hidden w-full text-left md:block">
        <thead role="rowgroup" className="block">
          <tr role="row" className={`${rowLayout} text-[13px] [&>th]:px-2 [&>th]:py-4 [&>th]:font-[420]`}>
            <th role="columnheader" scope="col" className="pl-6!">Talep</th>
            <th role="columnheader" scope="col">Durum</th>
            <th role="columnheader" scope="col" className="text-right">Teklifim</th>
            <th role="columnheader" scope="col" className="text-center">Gönderim</th>
            <th role="columnheader" scope="col">Son durum</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="block">
          {rows.map(row => (
            <tr role="row" key={row.id} className={`${rowLayout} relative border-t border-[#dde7e4] hover:bg-[#f4f8f7] [&>td]:px-2`}>
              <td role="cell" className="py-5 pl-6!">
                <Title row={row} />
                <span className="mt-1 block text-[13px]">{row.meta}</span>
              </td>
              <td role="cell"><OutgoingStatus row={row} /></td>
              <td role="cell" className="text-right text-[15px] text-[#102c2a]">{row.amountLabel}</td>
              <td role="cell" className="text-center">{row.sentLabel}</td>
              <td role="cell" className="pr-9!">
                <OutgoingTurn row={row} link />
                <ChevronRight aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
