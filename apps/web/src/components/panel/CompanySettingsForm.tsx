"use client";

import { type FormEvent, type ReactNode, useRef, useState } from "react";
import Image from "next/image";
import type { CompanySection } from "./CompanyProfilePanel";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { compressImageToDataUrl } from "@/lib/media/compress-image";

export type CompanySettingsValues = {
  name: string;
  legalName: string;
  description: string;
  phone: string;
  email: string;
  websiteUrl: string;
  city: string;
  district: string;
  address: string;
  taxNumber: string;
  taxOffice: string;
  logoUrl: string | null;
  coverUrl: string | null;
};

type Props = {
  companyId: string;
  initial: CompanySettingsValues;
  section: CompanySection | null;
  onSaved: (company: CompanySettingsValues) => void;
  onEdit: () => void;
  children: ReactNode;
};

function Summary({ form, onEdit, editing }: {
  form: CompanySettingsValues;
  onEdit: Props["onEdit"];
  editing: boolean;
}) {
  const location = [form.district, form.city].filter((part) => part.trim()).join(", ");
  const initials = form.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR");
  return (
    <aside className="tp-company-summary" aria-label="Profil önizlemesi">
      <h2>{editing ? "Müşteriler seni böyle görür" : "Firma özeti"}</h2>
      <div className={`tp-company-cover ${form.coverUrl ? "" : "tp-dots"}`}>
        {form.coverUrl && <Image unoptimized fill src={form.coverUrl} alt="" />}
      </div>
      <div className="tp-company-identity">
        <div className="relative z-10 -mt-10 tp-company-logo border-4 border-white">
          {form.logoUrl ? <Image unoptimized fill src={form.logoUrl} alt="Firma logosu" /> : initials}
        </div>
        <div>
          <h3>{form.name.trim() || "Firma adı"}</h3>
          {location && <p>{location}</p>}
        </div>
      </div>
      <div className="tp-company-about">
        <p>{form.description.trim() || "Firma tanıtımı henüz eklenmedi."}</p>
        {!editing && <button type="button" data-company-section="bilgiler"
          onClick={onEdit}>Düzenle</button>}
      </div>
      {form.websiteUrl.trim() && <p className="tp-company-website">{form.websiteUrl.trim()}</p>}
    </aside>
  );
}

export function CompanySettingsForm({ companyId, initial, section, onSaved, onEdit, children }: Props) {
  const router = useRouter();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState<"logo" | "cover" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function update<K extends keyof CompanySettingsValues>(
    key: K,
    value: CompanySettingsValues[K],
  ) {
    setSaved(false);
    setForm((current) => {
      const cityChanged = key === "city" && typeof value === "string" &&
        current.city.trim().toLocaleLowerCase("tr-TR") !== value.trim().toLocaleLowerCase("tr-TR");
      return { ...current, [key]: value, ...(cityChanged ? { district: "" } : {}) };
    });
  }

  async function onPickImage(
    kind: "logo" | "cover",
    file: File | undefined,
  ) {
    if (!file) return;
    setMediaBusy(kind);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: kind === "logo" ? 512 : 1600,
        maxHeight: kind === "logo" ? 512 : 640,
        quality: kind === "logo" ? 0.85 : 0.8,
        maxBytes: kind === "logo" ? 280_000 : 700_000,
      });
      update(kind === "logo" ? "logoUrl" : "coverUrl", dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Görsel yüklenemedi.");
    } finally {
      setMediaBusy(null);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);

    try {
      // Her bölüm yalnızca düzenleyebildiği alanları günceller.
      const { name, legalName, description, websiteUrl, phone, email, city, district, address,
        taxNumber, taxOffice, logoUrl, coverUrl } = form;
      const profile = section === "marka" ? { logoUrl, coverUrl }
        : section === "iletisim" ? { phone, email, city, district, address }
        : section === "vergi" ? { taxNumber, taxOffice }
        : { name, legalName, description, websiteUrl };
      const response = await fetch("/api/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-talepo-workspace": companyId },
        body: JSON.stringify({ profile }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        company?: { [K in keyof CompanySettingsValues]: CompanySettingsValues[K] | null };
      };

      if (!response.ok || !data.ok) {
        setError(data.message ?? "Kaydedilemedi.");
        return;
      }

      // Sunucunun düzelttiği metinleri ve e-postayı önizlemeye de yansıt.
      const result = data.company;
      const persisted = result ? {
        name: result.name ?? form.name,
        legalName: result.legalName ?? "",
        description: result.description ?? "",
        websiteUrl: result.websiteUrl ?? "",
        email: result.email ?? "",
        phone: result.phone ?? "",
        city: result.city ?? "",
        district: result.district ?? "",
        address: result.address ?? "",
        taxOffice: result.taxOffice ?? "",
        taxNumber: result.taxNumber ?? "",
        logoUrl: result.logoUrl,
        coverUrl: result.coverUrl,
      } : form;
      setForm(persisted);
      onSaved(persisted);
      setSaved(true);
      router.refresh();
    } catch {
      setError("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  const editing = !!section;
  const dirty = (Object.keys(form) as (keyof CompanySettingsValues)[]).some((key) => form[key] !== initial[key]);
  return (
    <div className="tp-company-grid">
      <Summary form={form} onEdit={onEdit} editing={editing} />
      {!editing ? children : (
        <form className="tp-company-edit" onSubmit={onSubmit} data-dirty={dirty} aria-busy={busy || mediaBusy !== null}>
          <fieldset disabled={busy || mediaBusy !== null}>
            {section === "marka" && (
              <>
                <legend>Logo ve kapak</legend>
                {(["logo", "cover"] as const).map((kind) => {
                  const isLogo = kind === "logo";
                  const key = isLogo ? "logoUrl" : "coverUrl";
                  const ref = isLogo ? logoInputRef : coverInputRef;
                  return (
                    <div className="tp-company-upload" key={kind}>
                      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp"
                        hidden onChange={(event) => {
                          void onPickImage(kind, event.target.files?.[0]);
                          event.target.value = "";
                        }} />
                      <button type="button" onClick={() => ref.current?.click()}>
                        {mediaBusy === kind && <LoaderCircle size={17} className="animate-spin" aria-hidden />}
                        {isLogo ? (form.logoUrl ? "Logoyu değiştir" : "Logo yükle")
                          : (form.coverUrl ? "Kapağı değiştir" : "Kapak görseli yükle")}
                      </button>
                      {form[key] && <button type="button" onClick={() => update(key, null)}>
                        {isLogo ? "Logoyu kaldır" : "Kapağı kaldır"}
                      </button>}
                    </div>
                  );
                })}
                <p>JPEG, PNG veya WebP biçiminde kare logo ve yatay kapak kullanın.</p>
              </>
            )}
            {section === "bilgiler" && (
              <>
                <legend>Firma bilgileri</legend>
                <label>Firma adı
                  <input required minLength={2} maxLength={120} value={form.name} onChange={(e) => update("name", e.target.value)} />
                </label>
                <label>Yasal unvan
                  <input maxLength={160} value={form.legalName} onChange={(e) => update("legalName", e.target.value)} placeholder="İsteğe bağlı" />
                </label>
                <label>Kısa tanıtım
                  <textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => update("description", e.target.value)}
                    placeholder="Firmanızı, ürünlerinizi ve hizmetlerinizi kısaca anlatın." />
                </label>
                <label>Web sitesi
                  <input maxLength={240} value={form.websiteUrl} onChange={(e) => update("websiteUrl", e.target.value)} placeholder="https://" />
                </label>
              </>
            )}
            {section === "iletisim" && (
              <>
                <legend>İletişim ve konum</legend>
                <label>Telefon
                  <input type="tel" maxLength={40} value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="05xx xxx xx xx" />
                </label>
                <label>E-posta
                  <input type="email" maxLength={120} value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="info@firma.com" />
                </label>
                <div className="tp-company-location">
                  <label>Şehir<input maxLength={80} value={form.city} onChange={(e) => update("city", e.target.value)} /></label>
                  <label>İlçe<input maxLength={80} value={form.district} onChange={(e) => update("district", e.target.value)} /></label>
                </div>
                <label>Adres
                  <input maxLength={400} value={form.address} onChange={(e) => update("address", e.target.value)} />
                </label>
              </>
            )}
            {section === "vergi" && (
              <>
                <legend>Vergi bilgileri</legend>
                <label>Vergi no
                  <input maxLength={32} value={form.taxNumber} onChange={(e) => update("taxNumber", e.target.value)} />
                </label>
                <label>Vergi dairesi
                  <input maxLength={80} value={form.taxOffice} onChange={(e) => update("taxOffice", e.target.value)} />
                </label>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {saved && <p role="status">Firma profili kaydedildi.</p>}
            <button type="submit">
              {busy && <LoaderCircle size={18} className="animate-spin" aria-hidden />}
              Profili kaydet
            </button>
          </fieldset>
        </form>
      )}
    </div>
  );
}
