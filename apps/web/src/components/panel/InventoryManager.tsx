"use client";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";

import { FormEvent, useState } from "react";
import { Boxes, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { toolAction, toolCard, toolField, toolGlyph, toolSecondary, toolText, toolTitle } from "./WorkspaceTools";
import { StockTerms,readTerms } from "./StockTerms";
export type InventoryItemDTO = {
  updatedAt:string;
  attributes?:{stockDetails?:import("@/lib/inventory/stock-details").Details;stockPhoto?:string;autoTerms?:{singleScope?:boolean;since?:number;days:number;cents:number}}|null;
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
    categoryLabel: "",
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
      const fields = new FormData(event.currentTarget);
      const response = await fetch("/api/company/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...readTerms(event.currentTarget),
          brand: fields.get("brand") ?? "", model: fields.get("model") ?? "",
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
        categoryLabel: "",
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
    <div className="min-w-0 space-y-5 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#d9e6e2] py-4">
        <h2 className={toolTitle}>
          <span className="sr-only">{companyName} stokları, </span>
          {items.length.toLocaleString("tr-TR")} ürün
        </h2>
        <div className="flex flex-wrap gap-2">
          {canWrite && canImport ? (
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              aria-expanded={importOpen}
              className={toolSecondary}
            >
              CSV’den içe aktar
            </button>
          ) : null}
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className={toolAction}
          >
            <Plus className="h-4 w-4" />
            Stok ekle
          </button>
        </div>
      </div>

      {importMessage ? (
        <p role="status" className="text-sm text-[#006b5d]">{importMessage}</p>
      ) : null}

      {saved && <p role="status" className="text-sm text-teal-900">{saved}</p>}
      <p className={`max-w-3xl ${toolText}`}>
        Eşleşme olduğunda Talepo, ürünü ekleyen kişiye bildirim gönderir.
        Yetkisi sona ermişse bildirim firma sahibine gider.
      </p>
      {importOpen && canImport ? (
        <form
          onSubmit={onImportCsv}
          className={toolCard}
        >
          <p className={toolTitle}>CSV içe aktarma</p>
          <p className={`mt-2 ${toolText}`}>
            Kolonlar: name|title, sku, brand, model, quantity, price, city, category
          </p>
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={6}
            aria-label="CSV verileri"
            className={`mt-3 font-mono ${toolField}`}
          />
          <p className="my-3 text-sm">CSV ile güncellenen ürünlerde isteğe bağlı yanıtlar ve otomatik teklif izni sıfırlanır. Fotoğraf korunur. Aktarımdan sonra her ürünü ayrı düzenleyebilirsin.</p>
          <p className="mb-2 text-xs leading-5">Bu seçim güncellenen satırlar dahil tüm aktarıma uygulanır.</p>
          <button
            type="submit"
            disabled={busy || !canWrite}
            className={`mt-3 ${toolAction}`}
          >
            İçe aktar
          </button>
        </form>
      ) : null}

      {open && (
        <form
          onSubmit={onCreate}
          className={toolCard}
        >
          <h2 className={toolTitle}>Yeni ürün</h2>
          <p className={`mt-2 mb-5 max-w-xl ${toolText}`}>
            Otomatik teklif göndermek isterseniz ürün bilgilerini girdikten sonra izin verebilirsiniz.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block min-w-0 sm:col-span-2">
              <span className="text-sm text-[#355d55]">Ürün adı</span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Örn. Mesh ofis sandalyesi"
                className={`mt-1.5 ${toolField}`}
              />
            </label>
            <label className="block min-w-0">
              <span className="text-sm text-[#355d55]">Kategori</span>
              <input
                value={form.categoryLabel}
                onChange={(e) =>
                  setForm((f) => ({ ...f, categoryLabel: e.target.value }))
                }
                className={`mt-1.5 ${toolField}`}
              />
            </label>
            <label className="block min-w-0">
              <span className="text-sm text-[#355d55]">Şehir</span>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="İstanbul"
                className={`mt-1.5 ${toolField}`}
              />
            </label>
            <label className="block min-w-0">
              <span className="text-sm text-[#355d55]">Adet</span>
              <input
                required
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) =>
                  setForm((f) => ({ ...f, quantity: e.target.value }))
                }
                className={`mt-1.5 ${toolField}`}
              />
            </label>
            <label className="block min-w-0">
              <span className="text-sm text-[#355d55]">SKU</span>
              <input
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                placeholder="İsteğe bağlı stok kodu"
                className={`mt-1.5 ${toolField}`}
              />
            </label>
            <label className="block min-w-0 sm:col-span-2">
              <span className="text-sm text-[#355d55]">Özel not</span>
              <textarea
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                rows={2}
                placeholder="Renk, ölçü, montaj bilgisi…"
                className={`mt-1.5 ${toolField}`}
              />
            </label>
          </div>
          <StockTerms creating product={form.title}/>
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={busy || !canWrite}
              className={toolAction}
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={toolSecondary}
            >
              Vazgeç
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? open || importOpen ? null : (
        <div className={`text-center ${toolCard}`}>
          <div className={`mx-auto ${toolGlyph}`}>
            <Boxes className="h-5 w-5" />
          </div>
          <h2 className={`mt-3 ${toolTitle}`}>Henüz stok yok</h2>
          <p className={`mx-auto mt-2 max-w-md ${toolText}`}>
            {canWrite ? "İlk ürününüzü eklemek için Stok ekle düğmesini kullanın." : "Firmanızın eklediği ürünler burada görünür."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <article
              key={item.id}
              className={toolCard}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 [overflow-wrap:anywhere]">
                <div>
                  <p className={toolTitle}>{item.title}</p>
                  <p className="mt-1 text-sm text-[#4b6863]">
                    {[item.categoryLabel, item.city, item.sku]
                      .filter(Boolean)
                      .join(" · ") || "Stok kalemi"}
                  </p>
                  <p className="mt-2 text-xs text-teal-800">{item.attributes?.autoTerms?.since ? "Otomatik teklif açık" : "Yalnız firma içi"}</p>
                  {item.notes && (
                    <p className="mt-2 text-sm text-[#4b6863]">{item.notes}</p>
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
                    className="inline-flex min-h-11 items-center gap-1 text-sm text-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Kaldır
                  </button>
                </div>
              </div>
              {canWrite && <details key={item.updatedAt} className="mt-3 border-t border-black/5">
              <summary className="cursor-pointer py-3 text-sm font-medium text-[#006b5d]">Fotoğraf ve teklif ayarları</summary>
              <form onSubmit={e=>void changeVisibility(item,e)}>
                <StockTerms product={item.title} item={{singleScope:item.attributes?.autoTerms?.singleScope,details:item.attributes?.stockDetails,photo:item.attributes?.stockPhoto,autoOffer:!!item.attributes?.autoTerms?.since,days:item.attributes?.autoTerms?.days,price:item.attributes?.autoTerms?String(item.attributes.autoTerms.cents/100):undefined}}/>
                <button disabled={busy} className={toolAction}>Değişiklikleri kaydet</button>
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
