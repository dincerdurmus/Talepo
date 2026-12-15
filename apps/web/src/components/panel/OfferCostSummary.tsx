import { formatMoneyFromCents } from "@/lib/offer/budget-offer-compare";
import type { OfferCost } from "@/lib/offer/offer-cost";

export function OfferCostSummary({
  cost,
  negotiated = false,
}: {
  cost?: OfferCost | null;
  negotiated?: boolean;
}) {
  if (negotiated) {
    return (
      <p className="mt-1 text-xs leading-5 text-amber-900">
        Karşı teklif için miktar, KDV ve nakliyeyi yeniden teyit edin.
      </p>
    );
  }
  if (!cost) {
    return (
      <p className="mt-1 text-xs leading-5 text-slate-600">
        Fiyatın hangi miktarı kapsadığını, KDV ve nakliye koşullarını teyit edin.
      </p>
    );
  }
  const { terms, addedVatCents, chargesKnown } = cost;
  const money = (cents: number) => formatMoneyFromCents(cents, terms.currency);
  const quantity = terms.quantity ? terms.quantity.toLocaleString("tr-TR") + " " + terms.unit : "Miktar belirtilmedi";
  const unitCents = terms.quantity && terms.quantity !== 1 && chargesKnown
    ? cost.amountCents / terms.quantity : null;
  const scope = terms.scope === "FULL" ? "Tam kapsam" : terms.scope === "PARTIAL" ? "Kısmi kapsam" : "Kapsam belirsiz";
  const vat = terms.vat === "INCLUDED" ? "KDV dahil"
    : terms.vat === "UNKNOWN" ? "KDV belirsiz"
    : addedVatCents === null ? "KDV hariç, oran eksik"
    : "KDV %" + (terms.vatRateBps! / 100).toLocaleString("tr-TR") + " +" + money(addedVatCents);
  const shipping = terms.shipping === "INCLUDED" ? "Nakliye dahil"
    : terms.shipping === "UNKNOWN" ? "Nakliye belirsiz"
    : terms.shippingCents === null ? "Nakliye hariç, bedel eksik"
    : "Nakliye +" + money(terms.shippingCents);
  return (
    <div className="mt-1 text-xs leading-5 text-slate-600">
      <p className={chargesKnown ? "font-medium text-teal-800" : "font-medium text-amber-900"}>
        {chargesKnown ? "KDV ve nakliye dahil" : "Ara toplam · Ek ücret olabilir"} · {scope}
      </p>
      <p className="tabular-nums">
        {terms.basis === "UNIT"
          ? quantity + " × " + money(terms.amountCents)
          : quantity + " · " + (cost.amountCents === terms.amountCents
            ? "Toplam fiyat" : "Ek ücretlerden önce " + money(terms.amountCents))}
      </p>
      <p>{vat} · {shipping}</p>
      {unitCents !== null ? (
        <p className="font-medium tabular-nums">
          Birim maliyet {unitCents < 1 ? "< " + money(1)
            : (Number.isInteger(unitCents) ? "" : "≈ ") + money(Math.round(unitCents))} / {terms.unit}
        </p>
      ) : null}
    </div>
  );
}
