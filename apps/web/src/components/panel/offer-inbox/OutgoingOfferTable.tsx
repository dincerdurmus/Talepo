import Link from "next/link";

import type { OutgoingOfferInboxBucket } from "@/lib/offer/outgoing-offer-inbox";

/**
 * FİRMA TEKLİF TABLOSU (kurucu, 2026-12-06: onaylı firma tasarımı).
 * Tekliflerim firma hesabında önce satır satır tablo olarak açılır; satıra
 * dokununca teklif ayrıntılı kart görünümünde vurgulanır (pazarlık, düzeltme,
 * mesaj orada). Bu bileşen yalnız listeler, hiçbir şey değiştirmez.
 */
export type OutgoingOfferTableRow = {
  id: string;
  title: string;
  meta: string;
  amountLabel: string;
  sentLabel: string;
  bucket: OutgoingOfferInboxBucket;
  unread: boolean;
  href: string;
};

const BUCKET_LOOK: Record<OutgoingOfferInboxBucket, { label: string; className: string; action: string }> = {
  sent: { label: "Yanıt bekliyor", className: "bg-[#fff4e5] text-[#9a3412]", action: "Teklifi gör" },
  negotiating: { label: "Pazarlıkta", className: "bg-[#ede9fe] text-[#5b21b6]", action: "Pazarlığa bak" },
  accepted: { label: "Kabul edildi", className: "bg-[#ccfbf1] text-[#115e59]", action: "Ayrıntı" },
  rejected: { label: "Olmadı", className: "bg-[#eef2f1] text-[#475569]", action: "Ayrıntı" },
  closed: { label: "Kapandı", className: "bg-[#eef2f1] text-[#475569]", action: "Ayrıntı" },
};

export function outgoingOfferBucketLabel(bucket: OutgoingOfferInboxBucket): string {
  return BUCKET_LOOK[bucket].label;
}

export function OutgoingOfferTable({ rows }: { rows: OutgoingOfferTableRow[] }) {
  return (
    <div className="overflow-x-auto rounded-[18px] border border-[#0f1f1d]/8 bg-white">
      <table className="w-full min-w-[720px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#0f1f1d]/8 text-xs font-semibold text-[#4b635f]">
            <th scope="col" className="px-4 py-3">Talep</th>
            <th scope="col" className="px-4 py-3">Teklifin</th>
            <th scope="col" className="px-4 py-3">Gönderildi</th>
            <th scope="col" className="px-4 py-3">Durum</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">İşlem</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const look = BUCKET_LOOK[row.bucket];
            return (
              <tr key={row.id} className="border-b border-[#0f1f1d]/6 last:border-0">
                <td className="px-4 py-3.5">
                  <p className="flex items-center gap-2 text-sm font-semibold text-[#0b2522]">
                    {row.unread ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#ea580c]" aria-label="Okunmadı" />
                    ) : null}
                    <span className="line-clamp-1">{row.title}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[#4b635f]">{row.meta}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3.5 text-sm font-bold text-[#0b2522]">{row.amountLabel}</td>
                <td className="whitespace-nowrap px-4 py-3.5 text-sm text-[#4b635f]">{row.sentLabel}</td>
                <td className="px-4 py-3.5">
                  <span className={`inline-flex h-[26px] items-center whitespace-nowrap rounded-full px-2.5 text-xs font-bold ${look.className}`}>
                    {look.label}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right">
                  <Link href={row.href} className="whitespace-nowrap text-[13px] font-semibold text-[#0f766e] hover:underline">
                    {look.action}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
