"use client";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

import { FormEvent, useState } from "react";
import { Boxes, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { StockTerms,readTerms } from "./StockTerms";
export type InventoryItemDTO = {
  updatedAt:string;
  attributes?:{stockDetails?:import("@/lib/inventory/stock-details").Details;stockPhoto?:string;autoTerms?:{since?:number;days:number;cents:number}}|null;
  id: string;
  title: string;
  categoryLabel: string | null;
  quantity: number;
  unit: string;
  sku: string | null;
  city: string | null;
  notes: string | null;
};

export function InventoryManager({
  companyName,
  initialItems,
  canImport = false,
}: {
  companyName: string;
  initialItems: InventoryItemDTO[];
  /** Corporate inventory_import entitlement */
  canImport?: boolean;
}) {
  const canWrite = useCompanyCanWrite();
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    "name,sku,brand,model,quantity,price,city,category\n",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [form, setForm] = useState({
    title: "",
    categoryLabel: "", brand: "", model: "",
    quantity: "1",
    unit: "adet",
    city: "",
    sku: "",
    notes: "",
  });

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/company/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...readTerms(event.currentTarget),
          brand: form.brand, model: form.model,
          title: form.title,
          categoryLabel: form.categoryLabel,
          quantity: Number(form.quantity),
          unit: form.unit,
          city: form.city || undefined,
          sku: form.sku || undefined,
          notes: form.notes || undefined,
        }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        scanned?: boolean;
        item?: InventoryItemDTO;
      };

      if (!response.ok || !data.ok || !data.item) {
        setError(data.message ?? "Eklenemedi.");
        return;
      }

      setSaved(data.scanned ? "Ürün kaydedildi. Uygun talepleri Bildirimler’de takip edebilirsin." : "Ürün kaydedildi ancak talep taraması tamamlanamadı.");
      setItems((current) => [data.item!, ...current]);
      setForm({
        title: "",
        categoryLabel: "", brand: "", model: "",
        quantity: "1",
        unit: "adet",
        city: "",
        sku: "",
        notes: "",
      });
      setOpen(false);
      router.refresh();
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function onImportCsv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canImport) return;
    setBusy(true);
    setError(null);
    setImportMessage(null);
    try {
      const response = await fetch("/api/monetization/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import", csv: csvText }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        message?: string;
        scanned?: boolean;
        result?: {created:number; updated:number; skipped:number; errors:unknown[]};
        created?: number;
        updated?: number;
        skipped?: number;
        errors?: Array<{ row: number; message: string }>;
      };
      if (!response.ok || !data.ok) {
        setError(data.message ?? "İçe aktarma başarısız.");
        return;
      }
      const totals = data.result ?? data;
      setImportMessage(
        `Oluşturulan: ${totals.created ?? 0} · Güncellenen: ${totals.updated ?? 0} · Atlanan: ${totals.skipped ?? 0}${
          totals.errors?.length ? ` · Hata: ${totals.errors.length}` : ""
        }`,
      );
      setSaved(data.scanned ? "Eşleşmeleri Bildirimler’de takip edebilirsin." : "Talep taraması tamamlanamadı.");
      const refresh = await fetch("/api/company/inventory").then(r=>r.ok?r.json():null).catch(()=>null);
      if (refresh?.items) setItems(refresh.items);
      setImportOpen(false);
      router.refresh();
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function changeVisibility(item: InventoryItemDTO,event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const terms=readTerms(event.currentTarget);
    try {
      const response = await fetch(`/api/company/inventory/${item.id}`, {
        method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({...terms,version:item.updatedAt}),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) { setError(data.message ?? "Tercih güncellenemedi."); return; }
      setItems(rows=>rows.map(row=>row.id===item.id?data.item:row));
      setSaved(!data.scanned?"Kaydedildi ancak tarama tamamlanamadı.":"Ürün tercihleri kaydedildi.");
      router.refresh();
    } catch { setError("Bağlantı hatası."); } finally { setBusy(false); }
  }

  async function onRemove(id: string) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/company/inventory/${id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { ok: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setError(data.message ?? "Silinemedi.");
        return;
      }
      setItems((current) => current.filter((item) => item.id !== id));
      router.refresh();
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700">
          {companyName} stokları
        </p>
        <div className="flex flex-wrap gap-2">
          {canWrite && canImport ? (
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full border border-teal-800/20 bg-white px-4 py-2.5 text-sm font-semibold text-teal-900"
            >
              CSV’den içe aktar
            </button>
          ) : null}
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setOpen((value) => !value)}
            className="inline-flex items-center gap-2 rounded-full bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            Stok ekle
          </button>
        </div>
      </div>

      {importMessage ? (
        <p className="text-xs font-medium text-teal-800">{importMessage}</p>
      ) : null}

      {saved && <p role="status" className="text-sm text-teal-900">{saved}</p>}
      <p className="text-sm leading-6 text-slate-700">Uygun bir talep bulunduğunda ürünü ekleyen yetkiliye Talepo içinde bildirim gider. Kişi artık yetkili değilse firma sahibi bilgilendirilir.</p>
      {importOpen && canImport ? (
        <form
          onSubmit={onImportCsv}
          className="rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm"
        >
          <p className="text-sm font-semibold text-teal-950">CSV içe aktarma</p>
          <p className="mt-1 text-xs text-teal-950/50">
            Kolonlar: name|title, sku, brand, model, quantity, price, city, category
          </p>
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={6}
            className="mt-3 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 font-mono text-xs outline-none"
          />
          <p className="my-3 text-sm">CSV ile güncellenen ürünlerde isteğe bağlı yanıtlar ve otomatik teklif izni sıfırlanır. Fotoğraf korunur. Aktarımdan sonra her ürünü ayrı düzenleyebilirsin.</p>
          <p className="mb-2 text-xs leading-5">Bu seçim güncellenen satırlar dahil tüm aktarıma uygulanır.</p>
          <button
            type="submit"
            disabled={busy || !canWrite}
            className="mt-3 inline-flex rounded-full bg-teal-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            İçe aktar
          </button>
        </form>
      ) : null}

      {open && (
        <form
          onSubmit={onCreate}
          className="rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm"
        >
          <div className="mb-6 rounded-2xl bg-[linear-gradient(110deg,#0a3032,#14685e)] p-5 text-white">
            <p className="text-xs font-medium text-[#a4f1d7]">Gizli Envanter</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">Yeni ürün</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-teal-50">Stok bilgilerin firmanda kalır. Otomatik teklif için ayrıca izin verebilirsin.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block min-w-0 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Ürün adı</span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Örn. Mesh ofis sandalyesi"
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none focus:border-teal-700/40"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-medium text-slate-700">Kategori</span>
              <input
                value={form.categoryLabel}
                onChange={(e) =>
                  setForm((f) => ({ ...f, categoryLabel: e.target.value }))
                }
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-medium text-slate-700">Şehir</span>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="İstanbul"
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-medium text-slate-700">Adet</span>
              <input
                required
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) =>
                  setForm((f) => ({ ...f, quantity: e.target.value }))
                }
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none"
              />
            </label>
            <label className="block min-w-0">
              <span className="text-xs font-medium text-slate-700">SKU</span>
              <input
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                placeholder="İsteğe bağlı stok kodu"
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none"
              />
            </label>
            {(["brand","model"] as const).map(key => <label key={key} className="block min-w-0">
              <span className="text-xs font-medium text-slate-700">{key === "brand" ? "Marka" : "Model"}</span>
              <input value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base" />
            </label>)}
            <label className="block min-w-0 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Özel not</span>
              <textarea
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2}
                placeholder="Renk, ölçü, montaj bilgisi…"
                className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base outline-none"
              />
            </label>
          </div>
          <StockTerms product={[form.title,form.categoryLabel,form.model].join(" ")}/>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={busy || !canWrite}
              className="rounded-full bg-teal-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full border border-black/10 px-4 py-2.5 text-sm font-medium"
            >
              Vazgeç
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? open || importOpen ? null : (
        <div className="rounded-[28px] border border-black/[0.06] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e7f7f2] text-teal-800">
            <Boxes className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-xl font-semibold">Henüz stok yok</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-black/45">
            Elinizdeki ürünleri ekleyin; uygun talepler geldiğinde eşleşme
            skoru yükselir.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-[22px] border border-black/[0.06] bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 [overflow-wrap:anywhere]">
                <div>
                  <p className="font-semibold [overflow-wrap:anywhere]">{item.title}</p>
                  <p className="mt-1 text-xs text-black/45">
                    {[item.categoryLabel, item.city, item.sku]
                      .filter(Boolean)
                      .join(" · ") || "Stok kalemi"}
                  </p>
                  <p className="mt-2 text-xs text-teal-800">{item.attributes?.autoTerms?.since ? "Otomatik teklif açık" : "Yalnız firma içi"}</p>
                  {item.notes && (
                    <p className="mt-2 text-sm text-black/50">{item.notes}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold text-teal-800">
                    {item.quantity} {item.unit}
                  </p>
                  <button
                    type="button"
                    disabled={busy || !canWrite}
                    onClick={() => void onRemove(item.id)}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Kaldır
                  </button>
                </div>
              </div>
              {canWrite && <details key={item.updatedAt} className="mt-3 border-t border-black/5">
              <summary className="cursor-pointer py-3 text-sm font-semibold text-teal-900">Fotoğraf ve teklif ayarları</summary>
              <form onSubmit={e=>void changeVisibility(item,e)}>
                <StockTerms product={[item.title,item.categoryLabel].join(" ")} item={{details:item.attributes?.stockDetails,photo:item.attributes?.stockPhoto,autoOffer:!!item.attributes?.autoTerms?.since,days:item.attributes?.autoTerms?.days,price:item.attributes?.autoTerms?String(item.attributes.autoTerms.cents/100):undefined}}/>
                <button disabled={busy} className="min-h-11 rounded-full bg-teal-800 px-5 text-sm text-white">Değişiklikleri kaydet</button>
              </form>
            </details>}
            </article>
          ))}
        </div>
      )}

      {error && !open && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
