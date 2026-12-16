"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, Ellipsis, Plus } from "lucide-react";
import { CompanySettingsForm, type CompanySettingsValues } from "@/components/panel/CompanySettingsForm";

export function CompanyActions({ inventory }: { inventory: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const links = (
    <>
      <Link href="/panel/ekip">Ekip</Link>
      <Link href="/panel/envanter">{inventory ? "Gizli envanter" : "Gizli Envanter eklentisi"}</Link>
      <Link href="/panel/firma/yeni"><Plus size={18} aria-hidden />Yeni firma oluştur</Link>
    </>
  );

  useEffect(() => {
    function close(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  return (
    <nav aria-label="Firma işlemleri">
      <div className="tp-company-links">{links}</div>
      <details ref={menu} onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }} onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
        <summary aria-label="Firma işlemleri"><Ellipsis aria-hidden /></summary>
        <div>{links}</div>
      </details>
    </nav>
  );
}

export type CompanySection = "marka" | "bilgiler" | "iletisim" | "vergi" | "kategoriler" | "eslesme";

type Props = {
  companyId: string;
  initial: CompanySettingsValues;
  categoryNames: string;
  matchingSummary: string;
  categories: ReactNode;
  matching: ReactNode;
};

export function CompanyProfilePanel({ companyId, initial, categoryNames, matchingSummary, categories, matching }: Props) {
  const [active, setActive] = useState<CompanySection | null>(null);
  const [company, setCompany] = useState(initial);
  const back = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const opener = useRef<CompanySection | null>(null);
  const location = [company.district, company.city].filter(Boolean).join(", ");
  const entries: [CompanySection, string, string][] = [
    ["marka", "Marka", "Logo ve kapak görseli"],
    ["bilgiler", "Firma bilgileri", company.legalName || company.name],
    ["iletisim", "İletişim ve konum", location || "Telefon, e-posta ve adres"],
    ["vergi", "Vergi bilgileri", "Vergi numarası ve dairesi"],
    ["kategoriler", "Hizmet kategorileri", categoryNames || "Kategori seçin"],
    ["eslesme", "Eşleşme tercihleri", matchingSummary || "İller, asgari adet ve uzmanlık alanları"],
  ];

  function open(section: CompanySection) {
    opener.current = section;
    setActive(section);
  }

  useEffect(() => {
    if (active) {
      back.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      if (opener.current) {
        const buttons = container.current?.querySelectorAll<HTMLButtonElement>(`[data-company-section="${opener.current}"]`);
        Array.from(buttons ?? []).find((button) => button.getClientRects().length)?.focus();
      }
    }
  }, [active]);

  function goBack() {
    const form = container.current?.querySelector(".tp-company-edit");
    if (form?.getAttribute("aria-busy") === "true") return;
    if (form?.getAttribute("data-dirty") === "true" && !window.confirm("Kaydedilmeyen değişikliklerden vazgeçilsin mi?")) return;
    setActive(null);
  }

  return (
    <div ref={container} className="tp-company-content" data-view={active ?? "ozet"}>
      {active && (
        <button type="button" ref={back} className="tp-company-back" onClick={goBack}>
          <ArrowLeft size={18} aria-hidden /> Firma profiline dön
        </button>
      )}
      <div hidden={active === "kategoriler" || active === "eslesme"}>
        <CompanySettingsForm key={active ?? "ozet"} companyId={companyId} initial={company} section={active} onSaved={setCompany}
          onEdit={() => open("bilgiler")}>
          <section className="tp-company-settings">
            <h2>Firma ayarları</h2>
            {entries.map(([key, title, detail]) => (
              <button type="button" key={key} data-company-section={key} onClick={() => open(key)}>
                <span>
                  {key === "marka" ? <><span className="tp-company-wide">Marka</span><span className="tp-company-small">Logo ve kapak</span></> : title}
                  <small>{detail}</small>
                </span>
                <ChevronRight size={19} aria-hidden />
              </button>
            ))}
          </section>
        </CompanySettingsForm>
      </div>
      <div hidden={active !== "kategoriler"} className="tp-company-categories">{categories}</div>
      <div hidden={active !== "eslesme"} className="tp-company-matches">
        {matching ?? (
          <>
            <h2>Eşleşme tercihleri</h2>
            <p>Önce bir hizmet kategorisi seçip kaydedin.</p>
            <button type="button" onClick={() => setActive("kategoriler")}>Hizmet kategorilerini aç</button>
          </>
        )}
      </div>
    </div>
  );
}
