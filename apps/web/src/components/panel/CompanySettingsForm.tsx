"use client";

import { FormEvent, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  ImagePlus,
  LoaderCircle,
  Save,
  Trash2,
} from "lucide-react";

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

export function CompanySettingsForm({
  initial,
}: {
  initial: CompanySettingsValues;
}) {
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
    setForm((current) => ({ ...current, [key]: value }));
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
      const response = await fetch("/api/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            name: form.name,
            legalName: form.legalName,
            description: form.description,
            phone: form.phone,
            email: form.email,
            websiteUrl: form.websiteUrl,
            city: form.city,
            district: form.district,
            address: form.address,
            taxNumber: form.taxNumber,
            taxOffice: form.taxOffice,
            logoUrl: form.logoUrl,
            coverUrl: form.coverUrl,
          },
        }),
      });

      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
      };

      if (!response.ok || !data.ok) {
        setError(data.message ?? "Kaydedilemedi.");
        return;
      }

      setSaved(true);
      router.refresh();
    } catch {
      setError("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  const location = [form.city, form.district].filter((part) => part.trim()).join(", ");

  return (
    <div className="flex flex-wrap items-start gap-5">
    <form
      onSubmit={onSubmit}
      className="min-w-0 flex-[999_1_560px] space-y-6 rounded-[22px] border border-teal-950/[0.08] bg-white p-5 sm:p-7"
    >
      <section>
        <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">Marka</h2>
        <p className="mt-1 text-[13px] leading-5 text-[#4b635f]">
          Logon menüde, tekliflerinde ve profilinde görünür.
        </p>

        {/* Kapak ve logo. Logo kapağın üstünde durur (kurucu, 2026-12-06). */}
        <div className="mt-4 overflow-hidden rounded-[20px] border border-teal-950/[0.08]">
          <div
            className={`relative flex h-36 items-start justify-end gap-2 p-3 sm:h-44 ${form.coverUrl ? "bg-cover bg-center" : "tp-dots"}`}
            style={form.coverUrl ? { backgroundImage: `url(${form.coverUrl})` } : undefined}
          >
            <button
              type="button"
              disabled={mediaBusy !== null}
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/95 px-3.5 text-xs font-semibold text-[#0b2522] shadow-sm"
            >
              {mediaBusy === "cover" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              {form.coverUrl ? "Kapağı değiştir" : "Kapak görseli yükle"}
            </button>
            {form.coverUrl && (
              <button
                type="button"
                onClick={() => update("coverUrl", null)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full bg-white/95 px-3 text-xs font-semibold text-black/55 shadow-sm"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kaldır
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-4 px-4 pb-4">
            <div className="relative z-10 -mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[20px] border-4 border-white bg-white shadow-[0_8px_22px_rgba(11,37,34,0.16)]">
              {form.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={form.logoUrl}
                  alt="Firma logosu"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Building2 className="h-8 w-8 text-black/25" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <button
                type="button"
                disabled={mediaBusy !== null}
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0f766e] px-3.5 text-xs font-semibold text-white transition hover:bg-[#115e59]"
              >
                {mediaBusy === "logo" ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                {form.logoUrl ? "Logoyu değiştir" : "Logo yükle"}
              </button>
              {form.logoUrl && (
                <button
                  type="button"
                  onClick={() => update("logoUrl", null)}
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-black/45 hover:text-black/70"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Logoyu kaldır
                </button>
              )}
              <p className="text-[12px] text-[#4b635f]">
                JPEG, PNG ya da WebP · logo kare, kapak yatay
              </p>
            </div>
          </div>
        </div>
      </section>

      <input
        ref={logoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          void onPickImage("logo", e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          void onPickImage("cover", e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <section className="space-y-4 border-t border-teal-950/[0.07] pt-6">
        <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">Firma bilgileri</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Firma adı" required>
            <input
              required
              minLength={2}
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Yasal unvan" hint="isteğe bağlı">
            <input
              value={form.legalName}
              onChange={(e) => update("legalName", e.target.value)}
              placeholder="A.Ş. / Ltd. unvanı"
              className={inputClass}
            />
          </Field>
        </div>

        <Field label="Kısa tanıtım">
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            placeholder="Firmanızı, ürün ve hizmetlerinizi kısaca anlatın…"
            className={`${inputClass} min-h-[110px] resize-y py-3`}
          />
        </Field>

        <Field label="Web sitesi">
          <input
            value={form.websiteUrl}
            onChange={(e) => update("websiteUrl", e.target.value)}
            placeholder="https://"
            className={inputClass}
          />
        </Field>
      </section>

      <section className="space-y-4 border-t border-teal-950/[0.07] pt-6">
        <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">İletişim ve konum</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefon">
            <input
              value={form.phone}
              onChange={(e) => update("phone", e.target.value)}
              placeholder="05xx xxx xx xx"
              className={inputClass}
            />
          </Field>
          <Field label="E-posta">
            <input
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              placeholder="info@firma.com"
              className={inputClass}
            />
          </Field>
          <Field label="Şehir">
            <input
              value={form.city}
              onChange={(e) => update("city", e.target.value)}
              placeholder="İstanbul"
              className={inputClass}
            />
          </Field>
          <Field label="İlçe">
            <input
              value={form.district}
              onChange={(e) => update("district", e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field label="Adres">
          <input
            value={form.address}
            onChange={(e) => update("address", e.target.value)}
            className={inputClass}
          />
        </Field>
      </section>

      <section className="space-y-4 border-t border-teal-950/[0.07] pt-6">
        <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">Vergi bilgileri</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vergi no">
            <input
              value={form.taxNumber}
              onChange={(e) => update("taxNumber", e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Vergi dairesi">
            <input
              value={form.taxOffice}
              onChange={(e) => update("taxOffice", e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      </section>

      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      {saved && (
        <p className="text-sm font-medium text-teal-800">
          Firma profili kaydedildi.
        </p>
      )}

      <button
        type="submit"
        disabled={busy || mediaBusy !== null}
        className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#0b2522] px-5 text-sm font-semibold text-white transition hover:bg-black disabled:opacity-60"
      >
        {busy ? (
          <LoaderCircle className="h-4 w-4 animate-spin" />
        ) : (
          <Save className="h-4 w-4" />
        )}
        Profili kaydet
      </button>
    </form>

    {/* Müşterinin gördüğü özet: yazdıkça değişir. */}
    <aside className="min-w-0 flex-[1_1_320px]" aria-label="Profil önizlemesi">
      <p className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-[#4b635f]">
        Müşteriler seni böyle görür
      </p>
      <div className="mt-3 overflow-hidden rounded-[22px] border border-teal-950/[0.08] bg-white shadow-[0_20px_50px_rgba(11,37,34,0.08)]">
        <div
          className={`h-28 ${form.coverUrl ? "bg-cover bg-center" : "tp-dots"}`}
          style={form.coverUrl ? { backgroundImage: `url(${form.coverUrl})` } : undefined}
        />
        <div className="px-5 pb-5">
          <div className="relative z-10 -mt-9 flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-[18px] border-[3px] border-white bg-white shadow-[0_8px_20px_rgba(11,37,34,0.14)]">
            {form.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.logoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <Building2 className="h-7 w-7 text-black/25" aria-hidden />
            )}
          </div>
          <p className="tp-display mt-3 text-xl font-bold text-[#0b2522]">
            {form.name.trim() || "Firma adı"}
          </p>
          {location ? (
            <p className="mt-1 text-[13px] font-semibold text-[#115e59]">{location}</p>
          ) : null}
          <p className="mt-2.5 whitespace-pre-line text-sm leading-6 text-[#33504b]">
            {form.description.trim() || "Kısa tanıtım yazınca burada görünür."}
          </p>
          {form.websiteUrl.trim() ? (
            <p className="mt-3 truncate text-[13px] font-semibold text-[#0f766e]">{form.websiteUrl.trim()}</p>
          ) : null}
        </div>
      </div>
    </aside>
    </div>
  );
}

const inputClass =
  "h-12 w-full rounded-2xl border border-black/10 bg-[#f8f8f6] px-4 text-sm outline-none transition focus:border-black/35 focus:ring-4 focus:ring-black/5";

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-medium">
        {label}
        {required ? null : hint ? (
          <span className="font-normal text-black/35"> ({hint})</span>
        ) : null}
      </label>
      {children}
    </div>
  );
}
