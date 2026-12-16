"use client";

import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";

type PanelExploreHomeProps = {
  matchedCount: number;
  total: number;
  showInterestPicker: boolean;
  corporate: boolean;
  search: string;
  searchFields: Record<string, string>;
  filters: ReactNode;
  filtered: boolean;
  clearHref: string;
  tabs: ReactNode;
  children: ReactNode;
};

export function PanelExploreHome({
  matchedCount, total, showInterestPicker, corporate, search, searchFields, filters,
  filtered, clearHref, tabs, children,
}: PanelExploreHomeProps) {
  const [open, setOpen] = useState(false);
  return (
    <section className="tp-discover">
      <div className="tp-discover-controls">
        <div className="tp-discover-head">
          <h1>Talepleri keşfet</h1>
          <div className="tp-discover-tools">
            <form method="get" role="search" className="tp-discover-search">
              {Object.entries(searchFields).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <button type="submit" aria-label="Ara"><Search size={19} /></button>
              <input type="search" aria-label="Talep ara" name="q" defaultValue={search}
                placeholder="Talep adı veya açıklama" enterKeyHint="search" />
            </form>
            {showInterestPicker ? (
              <Link href="/panel/talepler?tab=all" className="tp-discover-filter">
                Tüm talepler
              </Link>
            ) : (
              <button type="button" aria-controls="explore-filters" aria-expanded={open}
                className="tp-discover-filter" onClick={() => setOpen(!open)}>
                <SlidersHorizontal size={17} /> Filtrele
                {filtered && <span aria-label="Etkin filtreler" className="tp-discover-dot" />}
              </button>
            )}
          </div>
        </div>
        <nav className="tp-discover-tabs" aria-label="Talepler sekmeleri">
          <div>{tabs}</div>
          {!showInterestPicker && (
            <span aria-live="polite" title={`Size uygun ${matchedCount} talep`}>{total} talep</span>
          )}
        </nav>
        {filtered && !showInterestPicker && (
          <div className="tp-discover-applied">
            <span>{search ? `“${search}” için sonuçlar` : "Filtrelenmiş talepler"}</span>
            <Link href={clearHref}>Temizle</Link>
          </div>
        )}
        {!showInterestPicker && (
          <div id="explore-filters" hidden={!open} className="tp-discover-filters">
            {filters}
            {corporate ? (
              <p>Hizmet kategorilerinizi <Link href="/panel/firma">firma profilinden</Link> değiştirebilirsiniz.</p>
            ) : (
              <p>Kendi taleplerinize <Link href="/panel/taleplerim">Taleplerim</Link> üzerinden ulaşabilirsiniz.</p>
            )}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

export function ExploreTabLink({ href, active, children }: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined}>
      {children}
    </Link>
  );
}
