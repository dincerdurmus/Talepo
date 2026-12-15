import { TrMoneyInput } from "@/components/ui/TrMoneyInput";
import { formatMoneyFromCents } from "@/lib/offer/budget-offer-compare";
import { calculateOfferCost, OFFER_UNITS, parseOfferCents, parseOfferQuantity, type OfferCost, type OfferTerms } from "@/lib/offer/offer-cost";

export type CostFields = Pick<OfferTerms, "basis" | "scope" | "vat" | "shipping"> & {
  quantity: string;
  unit: typeof OFFER_UNITS[number];
  vatRate: string;
  shippingAmount: string;
};

export const initialCostFields: CostFields = {
  basis: "TOTAL",
  scope: "UNKNOWN",
  quantity: "",
  unit: "adet",
  vat: "UNKNOWN",
  vatRate: "",
  shipping: "UNKNOWN",
  shippingAmount: "",
};

export function parseCostFields(fields: CostFields, amount: string, currency: string) {
  const amountCents = parseOfferCents(amount);
  if (!amountCents) return { error: "Tutarı en fazla iki ondalık basamakla girin.", cost: null };
  const quantity = parseOfferQuantity(fields.quantity, fields.unit);
  if ((fields.basis === "UNIT" || fields.quantity.trim()) && !quantity) {
    return { error: "Ölçü birimine uygun pozitif bir miktar girin. Örneğin 10 adet veya 2,5 kg.", cost: null };
  }
  const rate = fields.vat === "EXCLUDED" ? fields.vatRate.trim() : "";
  const vatRateBps = parseOfferCents(rate);
  if (rate && (vatRateBps == null || vatRateBps > 10000 || !/^\d{1,3}([.,]\d{1,2})?$/.test(rate))) {
    return { error: "KDV oranı 0 ile 100 arasında olmalı.", cost: null };
  }
  const shipping = fields.shipping === "EXCLUDED" ? fields.shippingAmount.trim() : "";
  const shippingCents = parseOfferCents(shipping);
  if (shipping && shippingCents === null) return { error: "Geçerli bir nakliye bedeli girin.", cost: null };
  const cost = calculateOfferCost({
    currency,
    basis: fields.basis,
    amountCents,
    scope: fields.scope,
    quantity,
    unit: quantity ? fields.unit : null,
    vat: fields.vat,
    vatRateBps,
    shipping: fields.shipping,
    shippingCents,
  });
  return { cost, error: cost ? null : "Tutar veya miktar hesaplama sınırlarının dışında." };
}

export function OfferCostFields({
  fields, onChange, amount, onAmountChange, currency, placeholder, cost, disabled, fieldClass, labelClass,
}: {
  fields: CostFields;
  onChange: (value: CostFields) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  currency: string;
  placeholder: string;
  cost: OfferCost | null;
  disabled: boolean;
  fieldClass: string;
  labelClass: string;
}) {
  function patch(change: Partial<CostFields>) {
    onChange({ ...fields, ...change });
  }
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-4 sm:grid-cols-2">
      <label>
        <span className={labelClass}>Fiyat türü</span>
        <select className={fieldClass} value={fields.basis} onChange={(e) => patch({ basis: e.target.value as CostFields["basis"] })}>
          <option value="TOTAL">Toplam fiyat</option>
          <option value="UNIT">Birim fiyat</option>
        </select>
      </label>
      <label>
        <span className={labelClass}>{fields.basis === "TOTAL" ? "Toplam fiyat" : "Birim fiyat"} ({currency})</span>
        <TrMoneyInput required allowDecimals value={amount} onValueChange={onAmountChange}
          placeholder={fields.basis === "UNIT" ? "Örn. 9,50" : placeholder} className={fieldClass} maxLength={22} />
      </label>
      <label>
        <span className={labelClass}>Miktar{fields.basis === "TOTAL" ? " (isteğe bağlı)" : ""}</span>
        <input inputMode="decimal" required={fields.basis === "UNIT"} value={fields.quantity} maxLength={20}
          className={fieldClass} placeholder="Örn. 100" onChange={(e) => patch({ quantity: e.target.value })} />
        <span className="mt-1 block text-xs text-slate-600">Ölçülerde virgül kullanın. Örn. 2,5 kg</span>
      </label>
      <label>
        <span className={labelClass}>Ölçü birimi</span>
        <select className={fieldClass} value={fields.unit} onChange={(e) => patch({ unit: e.target.value as CostFields["unit"] })}>
          {OFFER_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
        </select>
      </label>
      {(["vat", "shipping"] as const).map((key) => (
        <div key={key} className="space-y-2">
          <label className="block">
            <span className={labelClass}>{key === "vat" ? "KDV" : "Nakliye"}</span>
            <select className={fieldClass} value={fields[key]} onChange={(e) => patch({ [key]: e.target.value })}>
              <option value="UNKNOWN">Belirtilmedi</option>
              <option value="INCLUDED">Dahil veya ek ücret yok</option>
              <option value="EXCLUDED">Fiyata eklenir</option>
            </select>
          </label>
          {fields[key] === "EXCLUDED" ? (
            <label className="block">
              <span className={labelClass}>{key === "vat" ? "KDV oranı (%)" : "KDV dahil nakliye (" + currency + ")"}</span>
              <input inputMode="decimal" placeholder="Bilinmiyorsa boş bırakın" maxLength={22}
                className={fieldClass} value={key === "vat" ? fields.vatRate : fields.shippingAmount}
                onChange={(e) => patch(key === "vat" ? { vatRate: e.target.value } : { shippingAmount: e.target.value })} />
            </label>
          ) : null}
        </div>
      ))}
      <label>
        <span className={labelClass}>Teklif kapsamı</span>
        <select className={fieldClass} value={fields.scope} onChange={(e) => patch({ scope: e.target.value as CostFields["scope"] })}>
          <option value="UNKNOWN">Belirtilmedi</option>
          <option value="FULL">Talebin tamamı</option>
          <option value="PARTIAL">Talebin bir kısmı</option>
        </select>
      </label>
      {cost ? (
        <div aria-live="polite" className="rounded-xl bg-teal-50 px-3 py-2 text-sm text-teal-950">
          <p>{cost.chargesKnown ? "KDV ve nakliye dahil toplam" : "Bilinen tutar"}</p>
          <strong className="text-lg tabular-nums">{formatMoneyFromCents(cost.amountCents, currency)}</strong>
          {!cost.chargesKnown ? <p className="text-xs text-amber-900">Belirsiz ücretler toplama eklenmedi.</p> : null}
        </div>
      ) : null}
    </fieldset>
  );
}
