"use client";

/**
 * KUTUCUKTAN SONRA "HANGİSİ?" ADIMI (kurucu kararı, 2026-12-01).
 *
 * Alt kategori kutucuğu seçildikten sonraki ilk soru: o kutucuğun altındaki
 * ürün ve hizmetler, tek dokunuşla. Bu dosya KARAR VERMEZ: hangi seçeneklerin
 * sorulacağı, listenin ne zaman katlanacağı ve çıkış etiketi kanonik
 * modelden (`tile-follow-up`) gelir; burada yalnız çizilir. Görünüm, soru
 * panelindeki liste satırlarıyla aynıdır.
 */

import { useMemo, useState } from "react";

import type { BrowseNode } from "@/lib/knowledge/types";
import {
  TILE_FOLLOW_UP_FOLD_AT,
  TILE_FOLLOW_UP_FOLDED_COUNT,
  TILE_FOLLOW_UP_HEADING,
  TILE_FOLLOW_UP_SEARCH_AT,
  TILE_FOLLOW_UP_SKIP_LABEL,
  type TileFollowUp,
} from "@/lib/request-composer/v2/tile-follow-up";

function fold(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(
      /[çğıöşü]/g,
      (m) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[m] ?? m,
    );
}

export function TileFollowUpStep(props: {
  model: TileFollowUp;
  onPick: (node: BrowseNode) => void;
  onSkip: () => void;
}) {
  const { model } = props;
  const [allOpen, setAllOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const searchable = model.options.length > TILE_FOLLOW_UP_SEARCH_AT;
  const needle = fold(filter.trim());
  const matching = useMemo(
    () =>
      needle
        ? model.options.filter((node) => fold(node.label).includes(needle))
        : model.options,
    [model.options, needle],
  );
  const folded =
    !needle && !allOpen && model.options.length > TILE_FOLLOW_UP_FOLD_AT;
  const visible = folded ? matching.slice(0, TILE_FOLLOW_UP_FOLDED_COUNT) : matching;

  return (
    <section
      data-testid="talep-tile-follow-up"
      aria-labelledby="talep-tile-follow-up-heading"
      className="mt-2 grid gap-3.5"
    >
      <div>
        <h3
          id="talep-tile-follow-up-heading"
          className="m-0 text-[26px] font-semibold leading-[1.12] tracking-[-0.035em] text-[#0f1f1d] sm:text-[30px] lg:text-[32px]"
        >
          {TILE_FOLLOW_UP_HEADING}
        </h3>
        <p className="mt-1.5 text-[15px] leading-6 text-[#0f1f1d]/50">
          {model.parentLabel}
        </p>
      </div>
      <div className="overflow-hidden rounded-[22px] bg-white shadow-[0_0_0_1px_rgba(11,25,23,0.07)]">
        {searchable ? (
          <div className="border-b border-[#0b1917]/[0.08] px-[18px] py-2.5">
            <label htmlFor="talep-tile-follow-up-search" className="sr-only">
              Listede ara
            </label>
            <input
              id="talep-tile-follow-up-search"
              data-testid="talep-tile-follow-up-search"
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={`Listede ara (${model.options.length})`}
              className="w-full bg-transparent text-[16px] text-[#0f1f1d] outline-none placeholder:text-[#a0afac]"
            />
          </div>
        ) : null}
        <div className={folded ? "" : "max-h-[420px] overflow-y-auto"}>
          {visible.map((node, index) => (
            <button
              key={node.id}
              type="button"
              data-testid="talep-tile-follow-up-option"
              onClick={() => props.onPick(node)}
              className={`flex min-h-[58px] w-full items-center gap-3.5 px-[18px] text-left text-[16px] text-[#0f1f1d] transition-colors hover:bg-[#f5f8f7] ${
                index === 0 ? "" : "border-t border-[#0b1917]/[0.08]"
              }`}
            >
              <span
                aria-hidden
                className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full border-[1.6px] border-[#a0afac]"
              />
              <span className="min-w-0 whitespace-normal break-words">{node.label}</span>
            </button>
          ))}
          {visible.length === 0 ? (
            <p className="m-0 px-[18px] py-3.5 text-sm text-[#0f1f1d]/50">
              Bu adla bir seçenek yok.
            </p>
          ) : null}
        </div>
        {!needle && model.options.length > TILE_FOLLOW_UP_FOLD_AT ? (
          <button
            type="button"
            data-testid="talep-tile-follow-up-show-all"
            aria-expanded={allOpen}
            onClick={() => setAllOpen((open) => !open)}
            className="flex min-h-12 w-full items-center border-t border-[#0b1917]/[0.08] px-[18px] text-sm font-medium text-[#0f766e]"
          >
            {allOpen ? "Daha az göster" : `Tümünü göster (${model.options.length})`}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        data-testid="talep-tile-follow-up-skip"
        onClick={props.onSkip}
        className="min-h-10 justify-self-start text-[13.5px] font-medium text-[#0f766e] underline underline-offset-4"
      >
        {TILE_FOLLOW_UP_SKIP_LABEL}
      </button>
    </section>
  );
}
