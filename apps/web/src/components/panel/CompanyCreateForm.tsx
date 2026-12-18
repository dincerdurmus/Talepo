"use client";

import { FormEvent, useState } from "react";
import { Building2, LoaderCircle } from "lucide-react";

import { toolAction, toolCard, toolField, toolGlyph, toolText, toolTitle } from "./WorkspaceTools";
import { CompanyCategoryPicker } from "@/components/panel/CompanyCategoriesForm";

export const COMPANY_DRAFT_STORAGE_KEY = "talepo_company_draft";

export type CompanyDraft = {
  name?: string;
  city?: string;
  taxNumber?: string;
  sector?: string;
  categorySlugs?: string[];
};

type CompanyCreateFormProps = {
  initial?: CompanyDraft;
  compact?: boolean;
};

function readDraftFromStorage(): CompanyDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(COMPANY_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as CompanyDraft;
  } catch {
    return null;
  }
}

function getInitialCompanyDraft(initial?: CompanyDraft): CompanyDraft {
  if (initial?.name || initial?.city || initial?.taxNumber) {
    return initial;
  }
  return readDraftFromStorage() ?? {};
}

function clearDraft() {
  try {
    sessionStorage.removeItem(COMPANY_DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function CompanyCreateForm({
  initial,
  compact = false,
}: CompanyCreateFormProps) {
  const [name, setName] = useState(() => getInitialCompanyDraft(initial).name ?? "");
  const [city, setCity] = useState(() => getInitialCompanyDraft(initial).city ?? "");
  const [taxNumber, setTaxNumber] = useState(
    () => getInitialCompanyDraft(initial).taxNumber ?? "",
  );
  const [categorySlugs, setCategorySlugs] = useState<string[]>(
    () => getInitialCompanyDraft(initial).categorySlugs ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, city, taxNumber, categorySlugs }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        company?: { id: string; name: string };
      };

      if (!response.ok || !data.ok) {
        setError(data.message ?? "Firma oluşturulamadı.");
        return;
      }

      clearDraft();
      // Hard navigation so the panel layout re-reads the company-context
      // cookie and memberships (soft push can keep a stale layout).
      window.location.assign("/panel");
      return;
    } catch {
      setError("Bağlantı hatası. Tekrar deneyin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className={`${toolCard} ${compact ? "space-y-3" : "space-y-5"}`}
    >
      <div>
        <div className="flex items-center gap-3">
          <span className={toolGlyph}><Building2 size={21} aria-hidden /></span>
          <h2 className={toolTitle}>Firma oluştur</h2>
        </div>
        <p className={`mt-3 ${toolText}`}>
          Firma oluşturulduğunda hesabınız bu firmaya geçer. Ekip sayfasından üye davet edebilirsiniz.
        </p>
      </div>

      <div className="space-y-4 text-[#355d55]">
        <div>
          <label htmlFor="company-name" className="mb-2 block text-sm font-medium">
            Firma adı
          </label>
          <input
            id="company-name"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Örn. Anadolu Ambalaj"
            className={toolField}
          />
        </div>

        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="company-city" className="mb-2 block text-sm font-medium">
              Şehir
            </label>
            <input
              id="company-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="İstanbul"
              className={toolField}
            />
          </div>
          <div>
            <label
              htmlFor="company-tax"
              className="mb-2 block text-sm font-medium"
            >
              Vergi no{" "}
              <span className="font-normal text-[#4b6863]">(isteğe bağlı)</span>
            </label>
            <input
              id="company-tax"
              value={taxNumber}
              onChange={(e) => setTaxNumber(e.target.value)}
              placeholder="Vergi numarası"
              className={toolField}
            />
          </div>
        </div>

        <fieldset className="min-w-0 [&_button]:min-h-10 [&_button]:text-[13px] [&_button]:font-[450]">
          <legend className="mb-1 text-sm font-medium">Hizmet kategorileri</legend>
          <p className="mb-3 text-xs leading-5 text-[#4b6863]">
            İlgili talepleri görmek için en az bir kategori seçin.
          </p>
          <CompanyCategoryPicker
            value={categorySlugs}
            onChange={setCategorySlugs}
          />
        </fieldset>
      </div>

      <p className="text-sm text-[#4b6863]">Gizli Envanter ayrı ücretli bir eklentidir.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className={`w-full ${toolAction}`}
      >
        {busy ? (
          <>
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Oluşturuluyor…
          </>
        ) : (
          "Firmayı oluştur"
        )}
      </button>
    </form>
  );
}
