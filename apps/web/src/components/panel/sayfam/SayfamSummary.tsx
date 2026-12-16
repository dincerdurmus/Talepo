import Link from "next/link";
import { ArrowRight, ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { MairaCharacter } from "@/components/request/talep/MairaCharacter";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";

export function Welcome({
  corporate, greeting, hint, children,
}: {
  corporate?: boolean;
  greeting: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="sf-hello">
      <div className="sf-salute">
        <div className="sf-face" aria-hidden>
          <MairaCharacter mood={corporate ? "buldu" : "hazir"} animated shadow={false} />
        </div>
        <div>
          <h1>{greeting}</h1>
          <p>{hint}</p>
        </div>
      </div>
      <div className="sf-actions" role="group" aria-label="Hızlı eylemler">
        {children}
      </div>
    </div>
  );
}

type Metric = {
  label: string;
  value: number | null;
  href: string;
  icon: LucideIcon;
  highlight?: boolean;
  note?: string;
};

export function SummaryMetrics({ items }: { items: Metric[] }) {
  return (
    <nav className="sf-stats" aria-label="Özet sayaçlar">
      {items.map(({ label, value, href, icon: Icon, highlight, note }) => (
        <Link key={label} href={href} title={note} className={highlight ? "sf-attention" : undefined}>
          <span className="sf-statIcon"><Icon size={21} aria-hidden /></span>
          <span className="sf-statNumber">{value ?? "…"}</span>
          <span className="sf-statText">{label}</span>
          {note && <span className="sr-only">{note}</span>}
          <ChevronRight size={17} aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

export function CardHeading({ title, href, label = "Tümünü gör" }: { title: string; href: string; label?: string }) {
  return (
    <div className="sf-heading">
      <h2>{title}</h2>
      <Link href={href}>{label} <ArrowRight size={17} aria-hidden /></Link>
    </div>
  );
}

type RequestItem = {
  title: string;
  coverImageUrl: string | null;
  city?: string | null;
  district?: string | null;
  categorySlug: string | null;
};

export function RequestThumb({ item }: { item: RequestItem }) {
  return (
    <div className="sf-thumb">
      <RequestGeoCover
        city={item.city}
        district={item.district}
        coverImageUrl={item.coverImageUrl}
        categorySlug={item.categorySlug}
        title={item.title}
        thumb
      />
    </div>
  );
}
