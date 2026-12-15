import Link from "next/link";

import type { OutgoingOfferInboxBucket } from "@/lib/offer/outgoing-offer-inbox";

/**
 * FİRMA TEKLİF TABLOSU (kurucu, 2026-12-06: onaylı firma tasarımı).
 * Tekliflerim firma hesabında masaüstünde tablo, telefonda özet olarak açılır; satıra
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
  cancelled: boolean;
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

function displayStatus(row: OutgoingOfferTableRow) {
  return row.cancelled ? { ...BUCKET_LOOK.closed, label: "İş iptal edildi" } : BUCKET_LOOK[row.bucket];
}

export function OutgoingOfferTable({ rows }: { rows: OutgoingOfferTableRow[] }) {
  return (
    <>
      <ul className="grid min-w-0 gap-3 md:hidden" aria-label="Teklif özetleri">
        {rows.map((row) => {
          const look = displayStatus(row);
          return (
            <li key={row.id} className="min-w-0 rounded-2xl border border-[#0f1f1d]/10 bg-white p-4 [overflow-wrap:anywhere]">
              <Link href={row.href} className="block">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${look.className}`}>{look.label}</span>
                  {row.unread ? <span className="text-xs font-semibold text-orange-800">Okunmadı</span> : null}
                  <span className="text-xs text-[#4b635f]">{row.sentLabel}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-base font-semibold text-[#0b2522]">
                  {row.title}
                </p>
                <p className="mt-1 text-sm text-[#4b635f]">{row.meta}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#0b2522]">{row.amountLabel}</span>
                  <span className="text-sm font-semibold text-teal-800">{look.action}</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto rounded-[18px] border border-[#0f1f1d]/8 bg-white md:block">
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
              const look = displayStatus(row);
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
    </>
  );
}
