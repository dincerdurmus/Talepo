"use client";

import Link from "next/link";
import { Send } from "lucide-react";
import { DollarPrice, ProfessionalPrice } from "@/components/pricing/ProfessionalPrice";
import { MAIRA_MONTHLY_CREDITS } from "@/lib/maira/credits";
import { OFFER_CREDIT_PACKS, PLAN_DEFINITIONS } from "@/lib/membership/plans";

function PackPrices({ onTest, pending }: { onTest?: (pack: string) => void; pending?: boolean }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-3">
      {Object.entries(OFFER_CREDIT_PACKS).map(([id, pack]) => (
        <li key={id} className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-[#e5f3ee] px-3 py-2 sm:flex-col sm:items-start">
          <span className="font-medium">{pack.credits} teklif</span>
          <span className="text-teal-800"><DollarPrice amount={pack.priceUsd} /></span>
          {onTest && (
            <button type="button" disabled={pending} onClick={() => onTest(id)} aria-label={pack.label + " test satın alımı"}>
              Test satın alımı
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function OfferPacks({ bonus, exhausted, onTest, pending }: {
  bonus: number;
  exhausted: boolean;
  onTest?: (pack: string) => void;
  pending: boolean;
}) {
  return (
    <section id="ek-teklif" className="tp-maira-wallet tp-offer-wallet" aria-labelledby="ek-teklif-baslik">
      <div className="tp-plan-heading">
        <h2 id="ek-teklif-baslik"><Send aria-hidden /> Ek teklif hakları</h2>
        <span>{bonus.toLocaleString("tr-TR")} hak</span>
      </div>
      {exhausted && <p role="status">Bu ayki teklif haklarınız bitti.</p>}
      <p>Önce aylık {PLAN_DEFINITIONS.STANDARD.monthlyOfferQuota} ücretsiz hakkınız kullanılır. Kalan ek haklar sonraki aya devreder. Teklif güncellemeleri ücretsizdir.</p>
      <PackPrices onTest={onTest} pending={pending} />
      <p>Fiyatlar TCMB dolar satış kuruyla güncellenir. {onTest ? "Test işlemlerinde ücret alınmaz." : "Paketler henüz satışa açılmadı."}</p>
      <a className="tp-plan-pro-link" href="#plan-karsilastirma">
        <span>Profesyonel <span><ProfessionalPrice /> / ay</span></span>
        <small>Sınırsız teklif ve {MAIRA_MONTHLY_CREDITS.toLocaleString("tr-TR")} Maira kredisi</small>
      </a>
    </section>
  );
}

export function OfferQuotaNotice() {
  return (
    <aside className="space-y-3 rounded-2xl border border-teal-900/10 bg-[#f2f8f6] p-4 text-sm text-teal-950">
      <p>Bu ayki teklif hakların bitti. Gelecek ay {PLAN_DEFINITIONS.STANDARD.monthlyOfferQuota} ücretsiz hakkın yenilenecek.</p>
      <PackPrices />
      <p>Ek paketler henüz satışa açılmadı. Profesyonel üyelikte sınırsız teklif verebilirsin.</p>
      <Link className="inline-flex min-h-11 items-center underline" href="/panel/plan#ek-teklif" target="_blank" rel="noopener">
        Paketleri ve üyelikleri karşılaştır
      </Link>
    </aside>
  );
}
