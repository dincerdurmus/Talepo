import { useState, type ChangeEvent, type ReactNode } from "react";
import { convertedOfferAmount, offerAmountInput } from "@/lib/offer/offer-price-preview";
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

// Only remove the separators from an already formatted value on a digit edit.
// Parsing a fresh paste still uses the strict amount / quantity grammar.
function editedNumber(event: ChangeEvent<HTMLInputElement>, previous: string) {
  const input = event.nativeEvent as InputEvent;
  const raw = event.currentTarget.value;
  const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(previous);
  if (grouped && (input.inputType?.startsWith("delete") ||
    (input.inputType === "insertText" && /^\d$/.test(input.data ?? "")))) {
    // A backspace in 35.500 must produce 3550, never the decimal price 35.50.
    return raw.replaceAll(".", "");
  }
  return raw;
}

type FieldsProps = {
  fields: CostFields;
  onChange: (value: CostFields) => void;
  currency: string;
  disabled: boolean;
  fieldClass: string;
  labelClass: string;
};

export function OfferCostFields({
  fields, onChange, amount, onAmountChange, currency, placeholder, cost, disabled, fieldClass, labelClass, children,
}: FieldsProps & {
  amount: string;
  onAmountChange: (value: string) => void;
  placeholder: string;
  cost: OfferCost | null;
  children: ReactNode;
}) {
  const [previousAmount, setPreviousAmount] = useState<string | null>(null);
  const total = fields.basis === "TOTAL";

  function changeBasis(basis: CostFields["basis"]) {
    if (basis === fields.basis) return;
    // Restore the original entry on a round trip, including for fractional quantities.
    const next = previousAmount ?? convertedOfferAmount(cost) ?? "";
    setPreviousAmount(previousAmount === null && amount ? amount : null);
    onAmountChange(next);
    onChange({ ...fields, basis });
  }

  function updateQuantity(change: Partial<CostFields>) {
    setPreviousAmount(null);
    onChange({ ...fields, ...change });
  }

  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 lg:gap-5">
      <div>
        <span className={labelClass} id="offer-basis">Fiyat türü</span>
        <div role="group" aria-labelledby="offer-basis" className="grid grid-cols-2 rounded-xl bg-[#e8f0ed] p-1">
          {(["TOTAL", "UNIT"] as const).map((basis) => (
            <button
              key={basis}
              type="button"
              onClick={() => changeBasis(basis)}
              aria-pressed={fields.basis === basis}
              className="min-h-10 rounded-[9px] text-sm text-[#4b6863] aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-[#006b5d] aria-pressed:shadow-sm"
            >
              {basis === "TOTAL" ? "Toplam fiyat" : "Birim fiyat"}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="offer-price" className={labelClass}>{total ? "Toplam fiyat" : "Birim fiyat"}</label>
        <div className="relative">
          <input
            id="offer-price"
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setPreviousAmount(null);
              onAmountChange(editedNumber(event, amount));
            }}
            onBlur={() => {
              const cents = parseOfferCents(amount);
              if (cents !== null) onAmountChange(offerAmountInput(cents));
            }}
            placeholder={total ? placeholder : "Örn. 9,50"}
            className={fieldClass + " pr-14"}
            maxLength={22}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[#4b6863]">{currency === "TRY" ? "TL" : currency}</span>
        </div>
        {previousAmount && !amount && (
          <p role="status" className="mt-1.5 text-xs text-amber-900">
            Fiyatı aynı tutarla çeviremedik. Yeni fiyatı girin veya önceki fiyat türüne dönün.
          </p>
        )}
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-3 lg:gap-4">
        <div className="min-w-0">
          <label className={labelClass} htmlFor="offer-quantity">Miktar{total ? <span className="ml-1 text-xs max-[360px]:hidden">(isteğe bağlı)</span> : " *"}</label>
          <div className="relative">
            <input
              id="offer-quantity"
              inputMode="decimal"
              required={!total}
              value={fields.quantity}
              maxLength={20}
              className={fieldClass + " pr-[4.65rem]"}
              placeholder="Örn. 100"
              onChange={(event) => updateQuantity({ quantity: editedNumber(event, fields.quantity) })}
              onBlur={() => {
                const quantity = parseOfferQuantity(fields.quantity, fields.unit);
                if (quantity) onChange({ ...fields, quantity: quantity.toLocaleString("tr-TR") });
              }}
            />
            <select
              aria-label="Ölçü birimi"
              className="absolute inset-y-0 right-1.5 w-[4.35rem] rounded-lg bg-transparent px-1 text-[14px] text-[#4b6863]"
              value={fields.unit}
              onChange={(e) => updateQuantity({ unit: e.target.value as CostFields["unit"] })}
            >
              {OFFER_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </div>
        </div>
        {children}
      </div>
      {fields.unit !== "adet" && (
        <p className="text-xs text-[#4b6863]">Ölçülerde virgül kullanın. Örn. 2,5 kg</p>
      )}
    </fieldset>
  );
}

export function OfferChargeFields({ fields, onChange, currency, disabled, fieldClass, labelClass }: FieldsProps) {
  function patch(change: Partial<CostFields>) {
    onChange({ ...fields, ...change });
  }
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3.5 sm:grid-cols-2">
      {(["vat", "shipping"] as const).map((key) => (
        <div key={key} className="min-w-0 space-y-2">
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
      <label className="min-w-0 sm:col-span-2">
        <span className={labelClass}>Teklif kapsamı</span>
        <select className={fieldClass} value={fields.scope} onChange={(e) => patch({ scope: e.target.value as CostFields["scope"] })}>
          <option value="UNKNOWN">Belirtilmedi</option>
          <option value="FULL">Talebin tamamı</option>
          <option value="PARTIAL">Talebin bir kısmı</option>
        </select>
      </label>
    </fieldset>
  );
}
