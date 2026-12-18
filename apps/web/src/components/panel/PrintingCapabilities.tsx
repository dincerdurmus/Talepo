"use client";

import { useState } from "react";
import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { groups } from "@/lib/printing/catalog";
import { jobUnits, operations, type JobUnit, type PrintCapability } from "@/lib/printing/types";
import styles from "./PrintingCapabilities.module.css";

type Props = {
  value: PrintCapability[];
  onChange: (value: PrintCapability[]) => void;
  disabled?: boolean;
  categoryCities?: string[];
};

const products = new Map(groups.flatMap(group => group.products.map(product => [product.id, product] as const)));
const quantityLimit = 1_000_000_000;

function format(value: number) {
  return value.toLocaleString("tr-TR");
}

/** One product can be quoted in more than one unit, each with its own limits. */
export function PrintingCapabilities({ value, onChange, disabled, categoryCities = [] }: Props) {
  const [groupId, setGroupId] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const group = groups.find(item => item.id === groupId);
  const provinces = categoryCities.length ? categoryCities : TURKEY_IL_NAMES;

  function availableUnits(productId: string, current?: number) {
    return jobUnits.filter(unit => !value.some((entry, index) =>
      current !== index && entry.productId === productId && entry.unit === unit));
  }

  function add(productId: string) {
    const unit = availableUnits(productId)[0];
    if (!unit || !products.has(productId)) return;
    // Never save made-up lead times or capacity. The empty values must be filled in.
    onChange([...value, {
      productId, unit, min: 0, max: 0, days: 0, cities: [], partner: false, operations: [],
    }]);
    setActive(value.length);
  }

  function update(index: number, change: Partial<PrintCapability>) {
    onChange(value.map((row, i) => i === index ? { ...row, ...change } : row));
  }

  return (
    <section className={styles.editor} aria-label="Matbaa ve ambalaj üretimi">
      <h3>Üretim kapasitesi</h3>
      <p>Teklif vermek istediğiniz ürünleri ekleyin. Her ürün için alabileceğiniz iş miktarını ve teslim süresini belirtin.</p>
      <div className={styles.grid}>
        <label>Ürün grubu
          <select disabled={disabled} value={groupId ?? ""}
            onChange={e => setGroupId(Number(e.target.value))}>
            <option value="" disabled>Grup seçin</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label>Ürün veya hizmet
          <select disabled={disabled || !group} value="" onChange={e => add(e.target.value)}>
            <option value="" disabled>Ürün ekleyin</option>
            {group?.products.map(p => (
              <option key={p.id} value={p.id} disabled={!availableUnits(p.id).length}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>
      {value.map((row, index) => {
        const product = products.get(row.productId);
        const decimal = row.unit === "m²" || row.unit === "kg" || row.unit === "metre";
        const step = decimal ? 0.001 : 1;
        const issue = !row.min || !row.max || !row.days ? "Miktar ve süreyi tamamlayın."
          : row.min > row.max || (row.minLot ?? 0) > row.max ? "Alt sınır, üst sınırı aşamaz."
          : !decimal && [row.min, row.max, row.minLot ?? 0].some(n => !Number.isInteger(n))
            ? "Bu birimde tam sayı girin." : "";
        const expanded = index === active;
        return (
          <div key={row.productId + "-" + index} className={styles.item}>
            <button type="button" disabled={disabled} aria-expanded={expanded} className={styles.toggle}
              onClick={() => setActive(expanded ? -1 : index)}>
              <span>{product?.name}
                <small>{issue || `${format(row.min)}–${format(row.max)} ${row.unit} · ${row.days} gün`}</small>
              </span>
              <span aria-hidden="true">{expanded ? "−" : "+"}</span>
            </button>
            {expanded && (
              <div className={styles.fields}>
                <p>{product?.capability}</p>
                <div className={styles.grid}>
                  <label>Birim
                    <select disabled={disabled} value={row.unit}
                      onChange={e => update(index, { unit: e.target.value as JobUnit })}>
                      {availableUnits(row.productId, index).map(unit => <option key={unit}>{unit}</option>)}
                    </select>
                  </label>
                  <label>Teslim süresi (gün)
                    <input type="number" disabled={disabled} inputMode="numeric" min="1" max="365"
                      required value={row.days || ""} onChange={e => update(index, { days: Number(e.target.value) })} />
                  </label>
                  <label>En az ({row.unit})
                    <input type="number" disabled={disabled} inputMode={decimal ? "decimal" : "numeric"}
                      min={step} max={quantityLimit} step={step} required value={row.min || ""}
                      onChange={e => update(index, { min: Number(e.target.value) })} />
                  </label>
                  <label>En fazla ({row.unit})
                    <input type="number" disabled={disabled} inputMode={decimal ? "decimal" : "numeric"}
                      min={row.min || step} max={quantityLimit} step={step} required value={row.max || ""}
                      onChange={e => update(index, { max: Number(e.target.value) })} />
                  </label>
                  <label>Çeşit başına en az
                    <input type="number" disabled={disabled} inputMode={decimal ? "decimal" : "numeric"}
                      min={step} max={row.max || quantityLimit} step={step} placeholder="Sınır yok"
                      value={row.minLot ?? ""} onChange={e => {
                        const next = { ...row };
                        if (e.target.value) next.minLot = Number(e.target.value);
                        else delete next.minLot;
                        onChange(value.map((item, i) => i === index ? next : item));
                      }} />
                  </label>
                  <label>Üretim
                    <select disabled={disabled} value={row.partner ? "partner" : "direct"}
                      onChange={e => update(index, { partner: e.target.value === "partner" })}>
                      <option value="direct">Kendi bünyemizde</option>
                      <option value="partner">İş ortağımızla</option>
                    </select>
                  </label>
                </div>
                <div>
                  <label>Teslimat bölgesi
                    <select value="" disabled={disabled || provinces.every(city => row.cities.includes(city))}
                      onChange={e => update(index, { cities: [...row.cities, e.target.value] })}>
                      <option disabled value="">{row.cities.length ? "İl ekle" : categoryCities.length ? "Kategorideki tüm iller" : "Türkiye geneli"}</option>
                      {provinces.filter(city => !row.cities.includes(city)).map(city => <option key={city}>{city}</option>)}
                    </select>
                  </label>
                  {row.cities.length > 0 && (
                    <div className={styles.cities}>
                      {row.cities.map(city => (
                        <button key={city} disabled={disabled} type="button" aria-label={city + " teslimat bölgesinden çıkar"}
                          onClick={() => update(index, { cities: row.cities.filter(p => p !== city) })}>
                          {city} ×
                        </button>
                      ))}
                    </div>
                  )}
                  {row.cities.some(city => !provinces.includes(city)) && (
                    <p>Kategori dışında kalan illere ait işler eşleşmez.</p>
                  )}
                </div>
                <div role="group" aria-label="Yapabildiğiniz işlemler">
                  <p>Yapabildiğiniz işlemler</p>
                  <div className={styles.operations}>
                    {operations.map(op => (
                      <label key={op}>
                        <input type="checkbox" disabled={disabled} checked={row.operations.includes(op)}
                          onChange={e => update(index, { operations: e.target.checked
                            ? [...row.operations, op] : row.operations.filter(item => item !== op) })} />
                        {op}
                      </label>
                    ))}
                  </div>
                </div>
                <button type="button" disabled={disabled} className={styles.remove} onClick={() => {
                  onChange(value.filter((_, i) => i !== index));
                  setActive(-1);
                }}>Ürünü kaldır</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
