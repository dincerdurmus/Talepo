"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { searchTaxonomyNodes } from "@/lib/discovery";
import { getTaxonomyNode, isTaxonomyLeaf, getTaxonomyChildren } from "@/lib/taxonomy";

const kinds: Record<string, string> = {
  CATEGORY: "Kategori", SUBCATEGORY: "Alt kategori", GROUP: "Ürün grubu",
  PRODUCT_TYPE: "Ürün", PART_TYPE: "Parça", SERVICE_TYPE: "Hizmet",
  COMMODITY_TYPE: "Emtia", TECHNICAL_TYPE: "Teknik özellik",
};

type TaxonomySearchBoxProps = {
  onPick: (nodeId: string, leafExact: boolean) => void;
};

export function TaxonomySearchBox({ onPick }: TaxonomySearchBoxProps) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hits = useMemo(() => q.trim().length >= 2 ? searchTaxonomyNodes(q, { limit: 10 }) : [], [q]);
  const show = open && q.trim().length >= 2;
  const expanded = show && hits.length > 0;

  useEffect(() => {
    if (expanded && active >= 0) {
      document.getElementById(listId + "-" + active)?.scrollIntoView({ block: "nearest" });
    }
  }, [active, expanded, listId]);

  function close() {
    setActive(-1);
    setOpen(false);
  }

  function pick(id: string) {
    const node = getTaxonomyNode(id);
    const exact = Boolean(node && isTaxonomyLeaf(node) && getTaxonomyChildren(id).length === 0);
    close();
    setQ("");
    onPick(id, exact);
  }

  return (
    <div className="relative min-w-0" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) close();
    }}>
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-teal-900/65" />
        <input
          ref={input}
          role="combobox"
          aria-label="Ürün veya hizmet kategorisi ara"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded && active >= 0 ? listId + "-" + active : undefined}
          value={q}
          onChange={event => { setQ(event.target.value); setActive(-1); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape" && show) {
              event.preventDefault();
              event.stopPropagation();
              close();
            } else if (hits.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              setOpen(true);
              const down = event.key === "ArrowDown";
              setActive(active < 0 ? (down ? 0 : hits.length - 1) :
                (active + (down ? 1 : -1) + hits.length) % hits.length);
            } else if (event.key === "Enter" && expanded) {
              event.preventDefault();
              pick(hits[active < 0 ? 0 : active].id);
            }
          }}
          placeholder="Ürün veya hizmet ara"
          className="h-12 w-full min-w-0 rounded-xl border border-teal-900/20 bg-white pl-10 pr-12 text-base text-teal-950 outline-none placeholder:text-teal-950/60 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
          autoComplete="off"
        />
        {q && (
          <button type="button" aria-label="Aramayı temizle"
            className="absolute right-0.5 top-0.5 grid size-11 place-items-center rounded-xl text-teal-900 hover:bg-teal-50"
            onClick={() => { setQ(""); close(); input.current?.focus(); }}>
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {expanded && (
        <ul id={listId} role="listbox" aria-label="Kategoriler"
          className="absolute z-20 mt-2 max-h-[min(45dvh,20rem)] w-full overflow-y-auto overscroll-contain rounded-2xl border border-teal-900/10 bg-white p-1.5 shadow-lg">
          {hits.map((hit, index) => (
            <li key={hit.id} id={listId + "-" + index} role="option" aria-selected={index === active}
              onMouseDown={event => event.preventDefault()}
              onClick={() => pick(hit.id)}
              className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm hover:bg-teal-50 aria-selected:bg-teal-50">
              <span className="min-w-0 font-medium text-teal-950 [overflow-wrap:anywhere]">
                {hit.label}
                {hit.matchedAlias !== hit.label && (
                  <span className="block text-xs font-normal text-teal-950/65">{hit.matchedAlias}</span>
                )}
              </span>
              <span className="shrink-0 text-xs text-teal-800">{kinds[hit.nodeType] ?? "Kategori"}</span>
            </li>
          ))}
        </ul>
      )}
      {show && !hits.length && (
        <p role="status" className="mt-2 text-sm leading-6 text-teal-950/75">
          Kategori bulunamadı. Daha kısa bir sözcükle deneyin veya listeden seçin.
        </p>
      )}
    </div>
  );
}
