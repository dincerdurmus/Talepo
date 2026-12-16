"use client";

import { ChevronDown, PanelsTopLeft, Table2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function OutgoingViewSwitch({
  table, tableHref, cardsHref,
}: {
  table: boolean;
  tableHref: string;
  cardsHref: string;
}) {
  const router = useRouter();
  const choice = table ? tableHref : cardsHref;
  return (
    <nav aria-label="Teklif görünümü" className="shrink-0 text-[14px] text-[#102c2a]">
      <label className="relative block md:hidden">
        <span className="sr-only">Görünüm</span>
        <select
          className="min-h-11 appearance-none rounded-xl border border-[#dde7e4] bg-white pr-9 pl-4"
          value={choice}
          onChange={event => router.push(event.target.value)}
        >
          <option value={tableHref}>Özet</option>
          <option value={cardsHref}>Kart</option>
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" aria-hidden />
      </label>
      <div className="hidden rounded-xl bg-[#e5eeeb] p-1 md:flex">
        {[
          { href: tableHref, label: "Tablo", Icon: Table2 },
          { href: cardsHref, label: "Kart", Icon: PanelsTopLeft },
        ].map(({ href, label, Icon }) => (
          <Link
            key={href}
            prefetch={false}
            href={href}
            aria-current={choice === href ? "page" : undefined}
            className="flex min-h-10 items-center gap-2 rounded-[9px] px-4 text-[#486460] hover:text-[#007869] aria-[current=page]:bg-white aria-[current=page]:text-[#102c2a]"
          >
            <Icon size={16} strokeWidth={1.6} aria-hidden />
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
