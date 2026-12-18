"use client";

import { guidedComposerEnabled } from "@/lib/printing/enabled";
import { lazy, Suspense, useState } from "react";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import type { CompanyMatchPreference } from "@/lib/monetization/company-match-preference";
import { parsePrintCapabilities } from "@/lib/printing/match";
// Defer the product editor and its styles until this category is selected.
const PrintingCapabilities = lazy(() => import("./PrintingCapabilities").then(m => ({ default: m.PrintingCapabilities })));

type Props = {
  companyId: string;
  categories: Array<{ id: string; name: string; slug: string; preference: CompanyMatchPreference | null }>;
  provinces: string[];
};

function draftFrom(value: CompanyMatchPreference | null) {
  return {
    minUnits: value?.minUnits?.toString() ?? "",
    cities: value?.cities ?? [],
    specialties: value?.specialties.join(", ") ?? "",
    paused: value?.paused ?? false,
    printing: value?.printing ?? [],
    dirty: false,
  };
}

export function CompanyMatchingPreferences(props: Props) {
  return props.categories.length ? <PreferencesForm key={props.companyId} {...props} /> : null;
}

function PreferencesForm({ companyId, categories, provinces }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState(categories[0].id);
  const [drafts, setDrafts] = useState<Record<string, ReturnType<typeof draftFrom>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const category = categories.find((entry) => entry.id === selected) ?? categories[0];
  const { id } = category;
  const draft = drafts[id] ?? draftFrom(category.preference);
  const showPrinting = category.slug === "printing" &&
    (guidedComposerEnabled() || !!category.preference?.printing?.length);

  function edit(change: Partial<typeof draft>) {
    setNotice(null);
    setDrafts((prev) => ({ ...prev, [id]: { ...draft, ...change, dirty: true } }));
  }

  async function save(reset = false) {
    if (busy || (reset && !window.confirm(`${category.name} için kayıtlı tercihler ve düzenlemeler silinsin mi?`))) return;
    const minUnits = draft.minUnits === "" ? null : Number(draft.minUnits);
    const specialties = draft.specialties.split(",").map((s) => s.trim()).filter(Boolean);
    if (!reset && minUnits !== null && (!Number.isInteger(minUnits) || minUnits < 1 || minUnits > 1_000_000_000)) {
      return setNotice({ error: true, text: "Minimum adet 1 ile 1.000.000.000 arasında bir tam sayı olmalı." });
    }
    if (!reset && (specialties.length > 8 || specialties.some((s) => !/^[\p{L}\p{N} -]{2,48}$/u.test(s) || !/\p{L}/u.test(s)))) {
      return setNotice({ error: true, text: "En fazla 8 alan yazın. Her alan 2–48 karakter olmalı ve en az bir harf içermeli. Rakam, boşluk ve kısa çizgi kullanabilirsiniz." });
    }
    if (!reset && specialties.some((s) => /(?:\d[ -]*){10}/.test(s))) {
      return setNotice({ error: true, text: "Uzmanlık alanlarına telefon numarası eklemeyin." });
    }
    const { cities, paused } = draft;
    const printing = category.slug === "printing" ? draft.printing : [];
    if (!reset && printing.length && !parsePrintCapabilities(printing)) {
      return setNotice({ error: true, text: "Ürünlerin miktar aralıklarını, birimlerini ve teslim sürelerini kontrol edin." });
    }
    const preference = reset || !(paused || cities.length || specialties.length || minUnits || printing.length)
      ? null : { minUnits, cities, specialties, paused, ...(printing.length ? { printing } : {}) };
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/company/matching-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-talepo-workspace": companyId },
        body: JSON.stringify({ categoryId: id, preference }),
      });
      const data: { ok: boolean; preference: CompanyMatchPreference | null; message?: string } = await response.json();
      if (!response.ok || !data.ok) return setNotice({ error: true, text: data.message || "Tercihler kaydedilemedi." });
      setDrafts((prev) => ({ ...prev, [id]: draftFrom(data.preference) }));
      router.refresh();
      setNotice({ error: false, text: data.preference ? "Kategori tercihleri kaydedildi." : "Kategori tercihleri sıfırlandı." });
    } catch {
      setNotice({ error: true, text: "Tercihler kaydedilemedi. Lütfen tekrar deneyin." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <header>
        <h2>Eşleşme tercihleri</h2>
        <p>Her hizmet kategorisi için ayrı tercih belirleyebilirsiniz.</p>
      </header>
      <fieldset disabled={busy}>
        <label>Hizmet kategorisi
          <select value={id} onChange={(e) => { setSelected(e.target.value); setNotice(null); }}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{drafts[c.id]?.dirty ? " (kaydedilmedi)" : ""}</option>)}
          </select>
        </label>
        <div className="tp-company-region">
          <div>
            <label>Hizmet verilen iller
              <select value="" disabled={draft.cities.length >= 81}
                onChange={(e) => edit({ cities: [...draft.cities, e.target.value] })}>
                <option value="" disabled>{draft.cities.length ? "İl ekle" : "İl tercihi yok"}</option>
                {provinces.filter((p) => !draft.cities.includes(p)).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            {!!draft.cities.length && (
              <div className="tp-company-city-list">
                {draft.cities.map((city) => <button type="button" key={city} aria-label={`${city} ilini kaldır`}
                  onClick={() => edit({ cities: draft.cities.filter((p) => p !== city) })}>
                  {city}<X aria-hidden size={14} />
                </button>)}
              </div>
            )}
          </div>
          <label>En az kaç adet?
            <input type="number" inputMode="numeric" min={1} max={1_000_000_000} step={1} placeholder="Sınır yok"
              value={draft.minUnits} onChange={(e) => edit({ minUnits: e.target.value })} />
            {showPrinting && <small>Adetle alınan tüm işler için geçerlidir.</small>}
          </label>
        </div>
        <label>Uzmanlık alanları
          <input value={draft.specialties} onChange={(e) => edit({ specialties: e.target.value })} placeholder="Kraft kutu, ofset baskı" />
          <small>En fazla 8 alanı virgülle ayırın. İletişim bilgisi eklemeyin.</small>
        </label>
        {showPrinting && (
          <Suspense fallback={<p role="status">Ürünler yükleniyor…</p>}>
            <PrintingCapabilities
              value={draft.printing}
              onChange={(printing) => edit({ printing })}
              disabled={busy}
              categoryCities={draft.cities}
            />
          </Suspense>
        )}
        <label className="tp-company-pause">
          <span>Yeni eşleşmeleri duraklat<small>Yalnızca bu kategoride geçerli.</small></span>
          <input type="checkbox" checked={draft.paused} onChange={(e) => edit({ paused: e.target.checked })} />
        </label>
        <div className="tp-company-match-actions">
          <button type="submit" disabled={!draft.dirty}>
            {busy ? "Kaydediliyor…" : "Tercihleri kaydet"}
          </button>
          <button type="button" onClick={() => void save(true)}>Kategoriyi sıfırla</button>
        </div>
        {notice && <p role={notice.error ? "alert" : "status"}>{notice.text}</p>}
        <details>
          <summary>Tercihler nasıl uygulanır?</summary>
          <p>İl ve adet seçimleri yeni eşleşmelerde ve otomatik stok tekliflerinde kullanılır. Adet sınırı yalnızca miktarı açıkça belirtilen taleplerde geçerlidir. Uzmanlık alanları uyum puanına katkı sağlar.</p>
          <p>Duraklattığınızda yeni eşleşme bildirimleri, firma önerileri ve otomatik stok teklifleri durur. Açık taleplere elle teklif verebilirsiniz. Kayıtlı uyarılarınız çalışmaya devam eder.</p>
        </details>
      </fieldset>
    </form>
  );
}
