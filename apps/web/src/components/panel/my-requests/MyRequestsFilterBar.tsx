"use client";

import Link from "next/link";
import { Archive, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  MY_REQUEST_FILTER_LABEL,
  MY_REQUEST_FILTERS,
  buildMyRequestsPath,
  type MyRequestFilter,
} from "@/lib/panel/my-requests-surface";

export function MyRequestsFilterBar({
  active,
  counts,
}: {
  active: MyRequestFilter;
  counts: Record<MyRequestFilter, number>;
}) {
  const [open, setOpen] = useState(false);
  const moreId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lastTab = active === "concluded" || active === "expired" ? active : "draft";

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const archive = (
    <Link className="trade-secondary" href="/panel/taleplerim?arsiv=1" onClick={() => setOpen(false)}>
      <Archive size={16} strokeWidth={1.5} aria-hidden /> Kişisel arşivim
    </Link>
  );

  return (
    <div className="trade-filters">
      <nav className="trade-tabs min-w-0 overflow-x-auto" aria-label="Taleplerim filtreleri">
        {MY_REQUEST_FILTERS.map((filter) => (
          <Link
            key={filter}
            className={filter === "all" || filter === "active" || filter === lastTab ? "" : "my-request-wide-tab"}
            href={buildMyRequestsPath(filter)}
            aria-current={filter === active ? "page" : undefined}
          >
            {MY_REQUEST_FILTER_LABEL[filter]} <span>{counts[filter]}</span>
          </Link>
        ))}
      </nav>
      <div className="my-request-wide-tab shrink-0">{archive}</div>
      <div ref={rootRef} className="my-request-more relative shrink-0">
        <button
          type="button"
          ref={trigger}
          className="flex size-11 items-center justify-center"
          aria-label="Daha fazla filtre ve arşiv"
          aria-expanded={open}
          aria-controls={moreId}
          onClick={() => setOpen((current) => !current)}
        >
          <SlidersHorizontal size={19} strokeWidth={1.5} aria-hidden />
        </button>
        {open && (
          <nav id={moreId} aria-label="Diğer filtreler" className="absolute right-0 z-20 grid min-w-52 rounded-2xl border border-[#dde7e4] bg-white p-2 text-sm shadow-lg">
            {MY_REQUEST_FILTERS.filter((filter) => filter !== "all" && filter !== "active" && filter !== lastTab).map((filter) => (
              <Link
                key={filter}
                className="flex min-h-11 items-center justify-between rounded-xl px-3 hover:bg-[#f4f8f7]"
                href={buildMyRequestsPath(filter)}
                onClick={() => setOpen(false)}
              >
                {MY_REQUEST_FILTER_LABEL[filter]} <span>{counts[filter]}</span>
              </Link>
            ))}
            <div className="border-t border-[#dde7e4] px-3">{archive}</div>
          </nav>
        )}
      </div>
    </div>
  );
}
