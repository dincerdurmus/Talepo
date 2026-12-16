"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FileText,
  Layers,
  MapPin,
  MoveRight,
  X,
} from "lucide-react";

import { PurchaseMemory } from "@/components/panel/my-requests/BuyerReorder";
import type { BrowseNode } from "@/lib/knowledge/types";
import { prefersReducedMotion } from "@/lib/motion/talep-motion";
import { getCategoryVisual } from "@/lib/visuals/category-visuals";

import { ConnectImport } from "./ConnectImport";
import type { MairaMood } from "./MairaCharacter";
import { MairaFace } from "./MairaFace";

const START_MOOD_CYCLE: readonly MairaMood[] = [
  "hazir",
  "dusunuyor",
  "soruyor",
  "okuyor",
  "buldu",
];

const EXAMPLE = "İstanbul Zeytinburnu’nda 1.000 adet tek renk baskılı kraft çanta arıyorum.";

// Sadece görüntüleme sırası. Kökler ve seçimler mevcut katalogdan gelir.
const FEATURED = ["printing", "technology", "furniture", "automotive", "machinery", "appliances"];

export type DetectedChip = {
  key: string;
  label: string;
  value: string;
};

type Props = {
  notice?: ReactNode;
  text: string;
  onTextChange: (value: string) => void;
  onSubmit: () => void;
  detected: DetectedChip[];
  examples: readonly string[];
  onPickExample: (example: string) => void;
  roots: BrowseNode[];
  onOpenCategories: () => void;
  onOpenCategory: (root: BrowseNode) => void;
};

function RailTile({ node, onClick }: { node: BrowseNode; onClick: () => void }) {
  const slug = node.categoryId || node.id;
  const visual = getCategoryVisual(slug);
  const image = FEATURED.includes(slug) ? `/categories/home/${slug}.webp` : visual.image;
  return (
    <button
      type="button"
      data-testid="talep-start-category"
      onClick={onClick}
      className="group flex min-w-0 flex-col gap-[11px] text-left text-[16px] leading-[1.35] font-[390] tracking-[-0.016em] hover:text-[#007869] max-[1100px]:text-[14px] max-[675px]:gap-[7px] max-[384px]:text-[13px]"
    >
      <span className="relative grid aspect-[1.55] w-full place-items-center overflow-hidden rounded-[14px] bg-[#f0f7f5] max-[675px]:aspect-[1.32] max-[675px]:rounded-[10px]">
        {image ? (
          <Image
            src={image}
            alt=""
            fill
            sizes="(max-width: 355px) 45vw, (max-width: 930px) 30vw, (max-width: 1304px) 15vw, 177px"
            className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.04]"
          />
        ) : (
          <visual.icon aria-hidden strokeWidth={1.4} className="size-8 text-[#007869]" />
        )}
      </span>
      <span className="max-w-full [overflow-wrap:anywhere]">{node.label}</span>
    </button>
  );
}

function MairaMark({ writing }: { writing: boolean }) {
  const [moodIdx, setMoodIdx] = useState(0);
  useEffect(() => {
    if (writing || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setMoodIdx((i) => (i + 1) % START_MOOD_CYCLE.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [writing]);

  return (
    <div
      data-testid="talep-start-maira"
      className="relative isolate mb-[10px] grid place-items-center max-[675px]:mb-2"
    >
      <svg
        aria-hidden
        viewBox="0 0 750 160"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -z-10 h-[160px] w-[750px] max-w-none -rotate-6 [mask-image:linear-gradient(90deg,transparent,#000_28%,#000_72%,transparent)] max-[675px]:h-[120px] max-[675px]:w-[120vw] max-[675px]:-rotate-8"
      >
        <g fill="none" stroke="#9bd9cc">
          <ellipse cx="375" cy="84" rx="171" ry="37" opacity=".5" />
          <ellipse cx="375" cy="84" rx="268" ry="52" opacity=".33" />
          <ellipse cx="375" cy="84" rx="374" ry="72" opacity=".22" />
        </g>
        <g fill="#81d1bf" stroke="#a6e9d9" strokeOpacity=".26" strokeWidth="4">
          <circle cx="254" cy="110" r="4" />
          <circle cx="496" cy="58" r="4" />
          <circle cx="185" cy="47" r="4" />
          <circle cx="565" cy="121" r="4" />
        </g>
      </svg>
      <MairaFace
        size={147}
        className="max-[675px]:size-[116px]!"
        mood={writing ? "okuyor" : START_MOOD_CYCLE[moodIdx]}
      />
    </div>
  );
}

export function TalepStartPanel({
  notice,
  text,
  onTextChange,
  onSubmit,
  detected,
  examples,
  onPickExample,
  roots,
  onOpenCategories,
  onOpenCategory,
}: Props) {
  const canSubmit = text.trim().length >= 5;
  const writing = Boolean(text.trim());
  const input = useRef<HTMLTextAreaElement>(null);
  const [showExamples, setShowExamples] = useState(false);
  const featured = FEATURED.flatMap((slug) =>
    roots.filter((node) => (node.categoryId || node.id) === slug),
  );
  const categories = [...featured, ...roots.filter((node) => !featured.includes(node))].slice(0, 6);

  function replaceText(value: string) {
    setShowExamples(false);
    onTextChange(value);
    input.current?.focus();
  }

  return (
    <section
      data-testid="talep-start"
      className="relative isolate overflow-x-clip bg-white text-[#102c2a] leading-[1.45]"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[550px] bg-[radial-gradient(ellipse_at_50%_10%,#e5f9f4_0%,#f4fbfa94_40%,#fff_70%)]"
      />
      <div className="mx-auto flex w-[89%] max-w-[1160px] flex-col items-center pt-[31px] pb-4 max-[930px]:w-[91%] max-[930px]:max-w-[730px] max-[675px]:pt-[29px] max-[675px]:pb-2">
        <MairaMark writing={writing} />
        <h1
          data-testid="talep-start-title"
          className="text-center text-[clamp(46px,3.8vw,57px)] leading-[1.1] font-[330] tracking-[-0.05em] max-[930px]:text-[44px] max-[675px]:text-[36px] max-[384px]:text-[33px]"
        >
          Ne arıyorsunuz?
        </h1>
        <p
          data-testid="talep-start-description"
          className="mt-[13px] text-center text-[18px] font-[345] tracking-[-0.015em] text-balance text-[#4f6d68] max-[930px]:text-[16px] max-[675px]:mt-[10px] max-[675px]:max-w-[318px] max-[675px]:text-[15.5px] max-[384px]:text-[14px]"
        >
          İhtiyacınızı yazın, ayrıntıları Maira ile netleştirin.
        </p>

        <div className="mt-[29px] w-full max-w-[798px] min-w-0 max-[675px]:mt-6 [&>section]:mb-4 [&>details]:mb-4 [&>section]:[overflow-wrap:anywhere]">
          {notice}
          {!notice && !writing && <PurchaseMemory />}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (canSubmit) onSubmit();
            }}
            className={`rounded-[22px] border bg-white pt-[23px] pr-[22px] pb-[19px] pl-[26px] transition-shadow focus-within:border-[#168a7e] focus-within:ring-4 focus-within:ring-[#edf9f5] max-[930px]:px-[17px] max-[930px]:pt-5 max-[930px]:pb-4 max-[675px]:rounded-[17px] max-[675px]:px-[13px] max-[675px]:pt-4 max-[675px]:pb-[13px] max-[384px]:px-[10px] ${writing
              ? "border-[#168a7e] shadow-[0_12px_30px_-4px_#3367560e] ring-4 ring-[#edf9f5]"
              : "border-[#adcac4] shadow-[0_12px_40px_-9px_#23494216,0_2px_6px_#326b6007]"
            }`}
          >
            <label htmlFor="talep-composer" className="sr-only">Talebinizi yazın</label>
            <textarea
              id="talep-composer"
              ref={input}
              rows={3}
              value={text}
              onChange={(event) => {
                setShowExamples(false);
                onTextChange(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  if (canSubmit) onSubmit();
                }
              }}
              placeholder="Örn. İstanbul’da 1.000 adet baskılı kraft çanta arıyorum."
              className="block h-[78px] w-full resize-none bg-transparent text-[21px] leading-[1.48] font-[365] tracking-[-0.019em] caret-[#00796b] outline-none placeholder:font-[340] placeholder:text-[#708782] max-[930px]:text-[19px] max-[675px]:h-[94px] max-[675px]:px-0.5 max-[675px]:text-[17.5px] max-[675px]:leading-[1.45] max-[355px]:h-[108px]"
            />
            <div className="mt-2 flex items-center gap-[18px] max-[675px]:mt-1.5 max-[675px]:gap-1.5">
              <div
                data-testid="talep-start-detected"
                aria-live="polite"
                className="flex min-w-0 flex-1 flex-wrap items-center gap-[9px] text-sm text-[#17665d] max-[675px]:gap-[5px] max-[675px]:text-[12.5px] max-[384px]:text-[12px]"
              >
                {!writing ? (
                  <div className="flex items-center text-[15px] text-[#007869] max-[675px]:text-[14px]">
                    <button type="button" className="inline-flex min-h-11 items-center gap-2 hover:underline" onClick={() => replaceText(EXAMPLE)}>
                      <FileText aria-hidden size={16} strokeWidth={1.5} /> Örnekle dene
                    </button>
                    {examples.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={showExamples}
                        aria-controls="talep-examples"
                        aria-label="Diğer örnekler"
                        className="grid size-11 place-items-center rounded-xl hover:bg-[#eef7f4]"
                        onClick={() => setShowExamples(!showExamples)}
                      >
                        <ChevronDown size={16} aria-hidden className={showExamples ? "rotate-180" : ""} />
                      </button>
                    )}
                  </div>
                ) : detected.map((chip) => {
                  const Icon = chip.key === "city" || chip.key === "district" ? MapPin : chip.key === "quantity" ? Layers : null;
                  return (
                    <span
                      key={chip.key}
                      title={`${chip.label} · ${chip.value}`}
                      className="inline-flex min-w-0 max-w-full items-center gap-[5px] rounded-lg bg-[#eef7f4] px-[11px] py-[7px] max-[675px]:gap-1 max-[675px]:px-[7px] max-[675px]:py-1.5 max-[384px]:px-1.5"
                    >
                      {Icon && <Icon aria-hidden size={15} strokeWidth={1.6} className="shrink-0 max-[675px]:w-[13px]" />}
                      <span className="sr-only">{chip.label} </span>
                      <span className="truncate">{chip.value}</span>
                    </span>
                  );
                })}
              </div>
              <button
                type="submit"
                data-testid="composer-intro-continue"
                aria-label="Devam et"
                disabled={!canSubmit}
                className="inline-flex h-12 min-w-[142px] shrink-0 items-center justify-center gap-[18px] rounded-[13px] bg-[#00786b] text-base font-[395] tracking-[-0.015em] text-white enabled:hover:bg-[#00675b] disabled:cursor-default disabled:bg-[#e1eeeb] disabled:text-[#5a736c] max-[675px]:size-[42px] max-[675px]:min-w-[42px] max-[675px]:rounded-full"
              >
                <span className="max-[675px]:hidden">Devam et</span>
                <ArrowRight aria-hidden size={19} strokeWidth={1.6} />
              </button>
            </div>
          </form>
          {!writing && (
            <div id="talep-examples" hidden={!showExamples} className="divide-y divide-[#e2ece9]">
              {examples.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => onPickExample(example)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left text-[15px] text-[#3a4c49] hover:text-[#007869]"
                >
                  {example}
                  <ChevronRight size={17} aria-hidden className="shrink-0" />
                </button>
              ))}
            </div>
          )}
          <div className="flex min-h-[46px] items-center justify-end px-[3px] max-[675px]:min-h-11 [&>button]:text-[13.5px] [&>button]:font-normal [&>button]:text-[#58756d]">
            {writing ? (
              <button type="button" onClick={() => replaceText("")} className="inline-flex min-h-11 items-center gap-1.5 hover:underline">
                <X aria-hidden size={15} strokeWidth={1.5} /> Metni temizle
              </button>
            ) : <ConnectImport onAccept={onPickExample} />}
          </div>
        </div>
      </div>

      <section aria-label="Kategoriler" className="mx-auto w-[89%] max-w-[1160px] border-t border-[#e2ece9] pt-[23px] pb-[38px] max-[930px]:w-[91%] max-[930px]:max-w-[730px] max-[675px]:pt-5 max-[675px]:pb-[27px]">
        <div className="mb-[18px] flex items-center justify-between max-[675px]:mb-[15px]">
          <h2 className="text-[23.5px] font-[370] tracking-[-0.034em] text-[#183530] max-[675px]:text-[21px]">
            Kategoriler
          </h2>
          <button type="button" onClick={onOpenCategories} className="inline-flex items-center gap-2.5 text-[15px] text-[#007869] hover:underline max-[675px]:text-[14px]">
            Tümünü gör <MoveRight aria-hidden size={19} strokeWidth={1.5} />
          </button>
        </div>
        <div className="grid grid-cols-6 gap-5 max-[1100px]:gap-[14px] max-[930px]:grid-cols-3 max-[930px]:gap-x-[13px] max-[930px]:gap-y-[19px] max-[675px]:gap-x-[10px] max-[675px]:gap-y-4 max-[355px]:grid-cols-2">
          {categories.map((root) => (
            <RailTile key={root.id} node={root} onClick={() => onOpenCategory(root)} />
          ))}
        </div>
      </section>
    </section>
  );
}
