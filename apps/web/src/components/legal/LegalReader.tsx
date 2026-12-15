"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import styles from "./LegalDocument.module.css";

type ReaderProps = {
  intro: ReactNode;
  contents: ReactNode;
  children: ReactNode;
  footer: ReactNode;
};

function reveal(root: HTMLElement, hash: string) {
  const section = document.getElementById(hash.slice(1));
  if (section instanceof HTMLDetailsElement && root.contains(section)) {
    section.open = true;
    section.scrollIntoView({ block: "start" });
  }
}

export function LegalReader({ intro, contents, children, footer }: ReaderProps) {
  const sections = useRef<HTMLDivElement>(null);
  const [allOpen, setAllOpen] = useState(false);

  useEffect(() => {
    const root = sections.current!;
    const followLink = () => reveal(root, window.location.hash);
    const sync = () => setAllOpen(!root.querySelector("details:not([open])"));

    // Include every clause in printouts, then restore the reader's own selection.
    let closed: HTMLDetailsElement[] = [];
    function beforePrint() {
      closed = Array.from(root.querySelectorAll<HTMLDetailsElement>("details:not([open])"));
      closed.forEach(section => { section.open = true; });
    }
    function afterPrint() {
      closed.forEach(section => { section.open = false; });
      closed = [];
    }

    root.addEventListener("toggle", sync, true);
    window.addEventListener("hashchange", followLink);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    followLink();
    sync();
    return () => {
      root.removeEventListener("toggle", sync, true);
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);

  function toggleAll() {
    sections.current?.querySelectorAll("details").forEach(section => { section.open = !allOpen; });
    setAllOpen(!allOpen);
  }

  return (
    <div className={styles.reading} onClick={event => {
      // A second visit to the same fragment does not fire hashchange.
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      if (link && sections.current && link.hash === window.location.hash) reveal(sections.current, link.hash);
    }}>
      <article>
        {intro}
        <div className={styles.tools}>
          <strong>Bölümler</strong>
          <button type="button" onClick={toggleAll} aria-controls="belge-bolumleri">
            {allOpen ? <>Tümünü kapat<Minus size={16} aria-hidden="true" /></> :
              <>Tümünü aç<Plus size={16} aria-hidden="true" /></>}
          </button>
        </div>
        <div ref={sections} id="belge-bolumleri">{children}</div>
        {footer}
      </article>
      {contents}
    </div>
  );
}
