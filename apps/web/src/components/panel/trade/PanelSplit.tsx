"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

type SplitProps = {
  label: string;
  header?: ReactNode;
  initialId?: string | null;
  items: {
    id: string;
    row: ReactNode;
    detail: ReactNode;
    /** Otomatik ilk önizlemede değil, yalnız bağlantıyla veya kullanıcı seçimiyle açıldığında. */
    whenOpened?: ReactNode;
  }[];
};

const compactQuery = "(max-width: 900px)";
function subscribe(onChange: () => void) {
  const query = window.matchMedia(compactQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const compactScreen = () => window.matchMedia(compactQuery).matches;
const serverScreen = () => false;

/** Sadece seçili ayrıntıyı bağla. Okunma ve animasyon diğer satırlarda başlamasın. */
export function PanelSplit(props: SplitProps) {
  return <Selection key={props.initialId ?? ""} {...props} />;
}

function Selection({ label, header, items, initialId }: SplitProps) {
  const regionId = useId();
  const compact = useSyncExternalStore(subscribe, compactScreen, serverScreen);
  const initialRow = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!initialId) return;
    const frame = requestAnimationFrame(() => {
      initialRow.current?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialId]);
  const [selection, setSelection] = useState(initialId);
  const [folded, setFolded] = useState(false);
  const selected = items.find(item => item.id === selection) ?? items[0];
  if (!selected) return null;

  const show = !compact || !folded || selected.id !== selection;
  const preview = show && (
    <div
      key={selected.id}
      role="region"
      id={regionId}
      aria-label={label + " ayrıntısı"}
      className="trade-preview"
    >
      {selected.detail}
    </div>
  );

  return (
    <div className="trade-split">
      {show && selected.id === selection ? selected.whenOpened : null}
      <div className="trade-list">
        {header ? <div className="trade-list-header">{header}</div> : null}
        {items.map(item => {
          const active = item.id === selected.id && show;
          return (
            <div key={item.id} className="trade-entry">
              <button
                ref={initialId === item.id ? initialRow : undefined}
                type="button"
                className="trade-row"
                aria-expanded={compact ? active : undefined}
                aria-pressed={!compact ? active : undefined}
                aria-controls={active ? regionId : undefined}
                onClick={event => {
                  setSelection(item.id);
                  setFolded(compact && active);
                  if (compact && !active) {
                    const row = event.currentTarget;
                    requestAnimationFrame(() => {
                      const entry = row.closest(".trade-entry");
                      if (entry && entry.getBoundingClientRect().bottom > window.innerHeight - 100) {
                        row.scrollIntoView({ block: "start" });
                      } else {
                        row.scrollIntoView({ block: "nearest" });
                      }
                    });
                  }
                }}
              >
                {item.row}
                <ChevronRight size={17} strokeWidth={1.6} aria-hidden />
              </button>
              {active && compact ? preview : null}
            </div>
          );
        })}
      </div>
      {!compact ? preview : null}
    </div>
  );
}
