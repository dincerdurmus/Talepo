"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS } from "@/lib/maira/credits";
import { FULL_MONTH_REQUESTS, mairaMargin, MARGIN_TARGET } from "@/lib/maira/margin";
import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";

const amount = (n: number, digits = 2) =>
  n.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const tl = (n: number, digits = 2) => amount(n, digits) + " TL";
const labels = {
  rate: "Dolar kuru (TL)",
  revenue: "Vergi hariç gelir (TL)",
  fee: "Ödeme komisyonu (TL)",
  overhead: "Diğer giderler (TL)",
  requestUsd: "Talep başına API (USD)",
};

export function MairaMargin({ rate }: { rate?: number }) {
  const [values, setValues] = useState({
    rate: rate ? String(rate).replace(".", ",") : "",
    revenue: "", fee: "", overhead: "", requestUsd: "0,014", reserve: true,
  });
  const model = mairaMargin(values);
  const result = model?.result;
  return <section className="md-card md-settings" data-testid="maira-margin">
    <div className="md-row">
      <h2><Calculator size={19} /> Profesyonel üyelikte kâr marjı</h2>
      <span>Aylık hedef · Vergi hariç gelirin %{MARGIN_TARGET * 100}’si</span>
    </div>
    <p>Tek üyede {MAIRA_MONTHLY_CREDITS.toLocaleString("tr-TR")} kredinin tamamı danışmanlığa ayrılırsa
      {" "}{FULL_MONTH_REQUESTS} talep karşılanır. Her talep {MAIRA_COSTS.request} kredidir.</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {(Object.keys(labels) as (keyof typeof labels)[]).map(key =>
        <label key={key} className="min-w-0">{labels[key]}
          <input type="text" inputMode="decimal" autoComplete="off" maxLength={15}
            value={values[key]} placeholder="Tutar girin"
            onChange={e => setValues({ ...values, [key]: e.target.value })} />
        </label>)}
    </div>
    <p>Komisyonu düşmeden önceki vergi hariç geliri girin. Diğer giderlere üye başına sunucu, destek ve ücretsiz kullanım maliyetlerini ekleyin.</p>
    <div className="md-actions">
      <button type="button" aria-pressed={values.reserve} className={values.reserve ? "md-primary" : ""}
        onClick={() => setValues({ ...values, reserve: !values.reserve })}>
        %25 güvenlik payı {values.reserve ? "açık" : "kapalı"}
      </button>
    </div>
    <div aria-live="polite">
      {model ? <>
        <div className="md-summary">
          <div className="md-row"><span>Üyelik bedeli · {PROFESSIONAL_MONTHLY_USD} USD</span><b>{tl(model.gross)}</b></div>
          <div className="md-row"><span>Aylık API tahmini · {amount(model.monthlyUsd, 2)} USD</span><b>{tl(model.api)}</b></div>
          {values.reserve && <div className="md-row"><span>Güvenlik payı dâhil API bütçesi</span><b>{tl(model.budget)}</b></div>}
          {result && <>
            <div className="md-row"><span>Hedefe göre aylık API sınırı</span><b>{tl(result.maximum)}</b></div>
            <div className="md-row"><span>Talep başına üst sınır</span><b>{tl(result.perRequest, 4)}</b></div>
            <div className="md-row"><span>Tahmini kâr ve marj</span><b>{tl(result.profit)} · %{amount(result.margin * 100, 2)}</b></div>
          </>}
        </div>
        {result ? <div className={result.fits ? "md-notice" : "md-alert"}>
          {result.fits
            ? "Hedef karşılanıyor. Aylık giderler için kalan pay "
            : "Hedefin altında. Aylık giderlerden azaltılması gereken tutar "}
          <strong>{tl(Math.abs(result.headroom))}</strong>
        </div> : <p>{model.aboveGross ? "Vergi hariç gelir üyelik bedelini aşamaz." :
          "Marjı görmek için gelir ve giderleri kuruş hassasiyetinde girin. Gider yoksa 0 yazın."}</p>}
      </> : <p role="alert">Geçerli bir kur ve talep başına pozitif API tutarı girin.</p>}
    </div>
    <p>Bu tahmin yalnızca danışmanlık içindir. Görseller ve diğer işlemler toplam gideri değiştirebilir. Buradaki değerler kaydedilmez, fiyat ve harcama limitlerini değiştirmez.</p>
  </section>;
}
