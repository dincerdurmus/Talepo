"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import type { CompanyMatchPreference } from "@/lib/monetization/company-match-preference";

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
    dirty: false,
  };
}

const field = "mt-1.5 block w-full min-w-0 rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm font-normal focus:border-teal-700 focus:outline-teal-700";
const hint = "mt-1 block text-xs font-normal leading-5 text-black/60";

export function CompanyMatchingPreferences(props: Props) {
  return props.categories.length ? <PreferencesForm key={props.companyId} {...props} /> : null;
}

function PreferencesForm({ companyId, categories, provinces }: Props) {
  const [selected, setSelected] = useState(categories[0].id);
  const [drafts, setDrafts] = useState<Record<string, ReturnType<typeof draftFrom>>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  const category = categories.find((entry) => entry.id === selected) ?? categories[0];
  const { id } = category;
  const draft = drafts[id] ?? draftFrom(category.preference);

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
    const preference = reset || !(paused || cities.length || specialties.length || minUnits)
      ? null : { minUnits, cities, specialties, paused };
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
      setNotice({ error: false, text: data.preference ? "Kategori tercihleri kaydedildi." : "Kategori tercihleri sıfırlandı." });
    } catch {
      setNotice({ error: true, text: "Tercihler kaydedilemedi. Lütfen tekrar deneyin." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}
      className="rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-teal-800/10 text-teal-800">
          <SlidersHorizontal aria-hidden className="size-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Eşleşme tercihleri</h2>
          <p className="mt-1 text-sm leading-6 text-black/60">Firmanıza uygun talepleri belirlemek için her kategoriyi ayrı kaydedin. İl ve minimum adet tercihleri yeni eşleşmelerde ve otomatik stok tekliflerinde kullanılır. Uzmanlık alanları uyum puanına katkı sağlar.</p>
        </div>
      </div>
      <fieldset disabled={busy} className="mt-5 min-w-0 space-y-4 text-sm font-semibold">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="min-w-0">Hizmet kategorisi
            <select value={id} className={field} onChange={(e) => { setSelected(e.target.value); setNotice(null); }}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{drafts[c.id]?.dirty ? " (kaydedilmedi)" : ""}</option>)}
            </select>
          </label>
          <label className="min-w-0">Minimum adet
            <input type="number" inputMode="numeric" min={1} max={1_000_000_000} step={1} placeholder="Sınır yok"
              className={field} value={draft.minUnits} onChange={(e) => edit({ minUnits: e.target.value })} />
            <span className={hint}>Yalnızca adet sayısı açıkça belirtilen taleplerde kullanılır.</span>
          </label>
        </div>
        <label className="block">Uzmanlık alanları
          <input value={draft.specialties} onChange={(e) => edit({ specialties: e.target.value })} className={field} placeholder="Kraft kutu, Ofset" />
          <span className={hint}>Ürün, hizmet veya üretim yöntemini virgülle ayırarak yazın. En fazla 8 alan ekleyin ve iletişim bilgisi paylaşmayın.</span>
        </label>
        <div>
          <label className="block">Hizmet verilen iller
            <select value="" className={field} disabled={draft.cities.length >= 81}
              onChange={(e) => edit({ cities: [...draft.cities, e.target.value] })}>
              <option value="" disabled>{draft.cities.length ? "İl ekle" : "İl tercihi yok"}</option>
              {provinces.filter((p) => !draft.cities.includes(p)).map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          {!!draft.cities.length && <div className="mt-2 flex flex-wrap gap-2">
            {draft.cities.map((city) => <button type="button" key={city} aria-label={`${city} ilini kaldır`}
              onClick={() => edit({ cities: draft.cities.filter((p) => p !== city) })}
              className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-2 text-xs text-teal-900 hover:bg-teal-100">
              {city}<X aria-hidden className="size-3.5" />
            </button>)}
          </div>}
        </div>
        <label className="flex items-start gap-2 rounded-xl bg-black/[0.03] p-3">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-teal-800" checked={draft.paused} onChange={(e) => edit({ paused: e.target.checked })} />
          <span>Bu kategoride yeni eşleşmeleri duraklat<span className={hint}>Yeni eşleşme bildirimleri, firma önerileri ve otomatik stok teklifleri durur. Açık talepleri inceleyebilir ve elle teklif verebilirsiniz. Kayıtlı uyarılarınız ayrı çalışır.</span></span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!draft.dirty} className="rounded-full bg-teal-800 px-5 py-2.5 text-white hover:bg-teal-900 disabled:opacity-50">
            {busy ? "Kaydediliyor…" : "Tercihleri kaydet"}
          </button>
          <button type="button" onClick={() => void save(true)} className="px-2 py-2.5 text-black/65 hover:underline">Kategoriyi sıfırla</button>
        </div>
      </fieldset>
      {notice && <p role={notice.error ? "alert" : "status"} className={`mt-3 text-sm ${notice.error ? "text-rose-700" : "text-teal-800"}`}>{notice.text}</p>}
    </form>
  );
}
