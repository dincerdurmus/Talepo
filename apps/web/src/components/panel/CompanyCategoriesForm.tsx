"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { LoaderCircle, Tags } from "lucide-react";

import { CompanySetupAi, type CompanySetupSuggestion } from "@/components/panel/CompanySetupAi";
import { usePublicCategories } from "@/hooks/usePublicCategories";

type CompanyCategoriesFormProps = {
  initialSlugs?: string[];
  companyId?: string;
  /** When true, used inside create-company flow (controlled by parent). */
  mode?: "create" | "edit";
  value?: string[];
  onChange?: (slugs: string[]) => void;
  /** Pro firma: "Tanıtımdan öner" açık; değilse kilitli tanıtım (kurucu, 2026-12-03). */
  aiEnabled?: boolean;
  /**
   * "personal": firması olmayan hesap (kurucu, 2026-12-03: "normal Pro olup
   * firma olmayanlarda da çıksın"). Kategoriler hesaba kaydedilir ve Talepler
   * sayfasındaki "Size uygun" sekmesi bunlarla açılır; öneri Hakkımda metninden çıkar.
   */
  scope?: "company" | "personal";
};

const SCOPE_TEXT = {
  company: {
    lead: "Seçtiğiniz kategorilerdeki talepler firmanıza eşleşir ve bildirim gelir. En az bir kategori seçmeniz önerilir.",
    saved: "Kategoriler kaydedildi. Yeni talepler bu alanlara göre size iletilir.",
    savedWithWords: "Kategoriler kaydedildi, takip kelimeleri Uyarılar'a eklendi. Yeni talepler bu alanlara göre size iletilir.",
  },
  personal: {
    lead: "Seçtiğiniz kategoriler Talepler sayfasındaki Size uygun sekmesinde açılır ve liste size göre sıralanır.",
    saved: "Kategoriler kaydedildi. Size uygun sekmesi bu kategorilerle açılır.",
    savedWithWords: "Kategoriler kaydedildi, takip kelimeleri Uyarılar'a eklendi. Size uygun sekmesi bu kategorilerle açılır.",
  },
} as const;

export function CompanyCategoryPicker({
  value,
  onChange,
  highlight = [],
}: {
  value: string[];
  onChange: (slugs: string[]) => void;
  /** Yapay zekânın önerdiği kategoriler halkayla gösterilir. */
  highlight?: string[];
}) {
  const categories = usePublicCategories();
  useEffect(() => {
    if (!categories) return;
    const activeSlugs = new Set(categories.map((category) => category.id));
    const next = value.filter((slug) => activeSlugs.has(slug));
    if (next.length !== value.length) onChange(next);
  }, [categories, value, onChange]);
  function toggle(slug: string) {
    if (value.includes(slug)) {
      onChange(value.filter((item) => item !== slug));
      return;
    }
    onChange([...value, slug].slice(0, 12));
  }

  return (
    <div className="flex flex-wrap gap-2">
      {(categories ?? []).map((category) => {
        const active = value.includes(category.id);
        const suggested = highlight.includes(category.id);
        return (
          <button
            key={category.id}
            type="button"
            onClick={() => toggle(category.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              active
                ? "bg-teal-800 text-white"
                : "bg-black/[0.04] text-black/55 hover:bg-black/[0.07]"
            }${suggested ? " ring-2 ring-teal-300 ring-offset-1" : ""}`}
          >
            {category.label}
          </button>
        );
      })}
    </div>
  );
}

export function CompanyCategoriesForm({
  initialSlugs = [],
  companyId,
  aiEnabled = false,
  scope = "company",
}: CompanyCategoriesFormProps) {
  const router = useRouter();
  const text = SCOPE_TEXT[scope];
  const [slugs, setSlugs] = useState(initialSlugs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<string[]>([]);
  const [keywords, setKeywords] = useState<Array<{ text: string; on: boolean }>>([]);

  /**
   * Öneri yalnız formu doldurur, kaydetmez (kurucu: "firma onaylayınca").
   * Önerilen kategoriler mevcut seçime EKLENİR; firmanın seçtiği hiçbir
   * kategori kaldırılmaz, yoksa firma o kategorinin taleplerini kaçırırdı.
   */
  function applySuggestion(suggestion: CompanySetupSuggestion) {
    const picked = suggestion.categories.map((category) => category.slug);
    setSuggested(picked);
    setSlugs((current) => [...new Set([...current, ...picked])].slice(0, 12));
    setKeywords(suggestion.keywords.map((text) => ({ text, on: true })));
    setOk(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setOk(null);

    try {
      const response = await fetch(scope === "personal" ? "/api/profile/service-categories" : "/api/company", {
        method: scope === "personal" ? "PUT" : "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(scope === "company" && companyId ? { "x-talepo-workspace": companyId } : {}),
        },
        body: JSON.stringify({ categorySlugs: slugs }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.message ?? "Güncellenemedi.");
        return;
      }
      if (scope === "company") router.refresh();
      const chosen = keywords.filter((keyword) => keyword.on).map((keyword) => keyword.text);
      if (chosen.length > 0) {
        /* Takip kelimeleri tek uyarı kuralına yazılır; kelimelerden biri geçen yeni talep bildirilir. */
        const alert = await fetch("/api/monetization/alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create", name: "Tanıtımdan takip kelimeleri", keywords: chosen.join(", ") }),
        });
        const alertData = (await alert.json().catch(() => ({}))) as { ok?: boolean; alreadyExists?: boolean; message?: string };
        if (!alert.ok && !alertData.alreadyExists) {
          setError(`Kategoriler kaydedildi; takip kelimeleri kaydedilemedi: ${alertData.message ?? "bağlantı hatası"}.`);
          return;
        }
        setKeywords([]);
        setSuggested([]);
        setOk(text.savedWithWords);
        return;
      }
      setSuggested([]);
      setOk(text.saved);
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-800/10 text-teal-800">
          <Tags className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Hizmet kategorileri
          </h2>
          <p className="mt-1 text-sm leading-6 text-black/45">{text.lead}</p>
        </div>
      </div>

      <div className="mt-5">
        <CompanySetupAi enabled={aiEnabled} onSuggestion={applySuggestion} source={scope} />
      </div>

      <div className="mt-4">
        <CompanyCategoryPicker value={slugs} onChange={setSlugs} highlight={suggested} />
      </div>

      {keywords.length > 0 ? (
        <div data-testid="company-setup-keywords" className="mt-4">
          <p className="text-xs font-semibold text-black/60">Takip kelimeleri</p>
          <p className="mt-0.5 text-xs text-black/45">
            Seçili kelimelerden biri geçen yeni talepler size bildirilir. Kaydedince Uyarılar&apos;a eklenir.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {keywords.map((keyword) => (
              <button
                key={keyword.text}
                type="button"
                onClick={() =>
                  setKeywords((current) =>
                    current.map((item) => (item.text === keyword.text ? { ...item, on: !item.on } : item)),
                  )
                }
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  keyword.on ? "bg-teal-800 text-white" : "bg-black/[0.04] text-black/45 line-through"
                }`}
              >
                {keyword.text}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {error && (
        <p className="mt-4 text-sm font-medium text-red-600">{error}</p>
      )}
      {ok && (
        <p className="mt-4 text-sm font-medium text-teal-800">{ok}</p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-5 inline-flex items-center gap-2 rounded-full bg-black px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-black/85 disabled:opacity-60"
      >
        {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
        Kategorileri kaydet
      </button>
    </form>
  );
}
