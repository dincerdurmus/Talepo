"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { ArrowRight, CarFront, Factory, Package, Pencil, PenTool, Sparkles, X } from "lucide-react";
import { setLearnedRoutes, type LearnedRoute } from "@/lib/request-understanding/learned-routes";
import type { HomeSummary } from "./home-request-summary";
import styles from "./HomeComposer.module.css";

const examples = [
  { label: "Kraft kutu", icon: Package, text: "İstanbul’a teslim 10.000 adet kraft kutu arıyorum." },
  { label: "Mercedes C200", icon: CarFront, text: "Mercedes C200 arıyorum." },
  { label: "CNC torna", icon: Factory, text: "İstanbul’da ikinci el CNC torna tezgâhı arıyorum." },
  { label: "Logo tasarımı", icon: PenTool, text: "Logo tasarımı yaptıracağım." },
];

function MairaPreview({ query, append }: { query: string; append: (text: string) => void }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // Fetch only the approved dictionary. No draft is sent from the homepage.
    const controller = new AbortController();
    fetch("/api/learned-routes", { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((data: { routes?: LearnedRoute[] } | null) => {
        if (!controller.signal.aborted && Array.isArray(data?.routes)) {
          setLearnedRoutes(data.routes);
          setLoaded(true);
        }
      })
      .catch(() => {}); // Local analysis still works offline.
    return () => controller.abort();
  }, []);
  const [result, setResult] = useState<{ query: string; summary: HomeSummary } | null>(null);
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const { homeRequestSummary } = await import("./home-request-summary");
        if (current) setResult({ query, summary: homeRequestSummary(query) });
      } catch {
        // Loading the optional summary must never block the ordinary GET form.
        if (current) setResult({ query, summary: { rows: [], note: "Özet şu anda açılamıyor. Yazdıklarınızla devam edebilirsiniz." } });
      }
    }, 280);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, loaded]);
  const summary = result?.query === query ? result.summary : null;
  const question = summary?.question;
  return (
    <aside className={styles.summary} aria-label="Maira talep özeti">
      <div className={styles.title}>
        <span><Sparkles size={20} aria-hidden /></span>
        <div><small>Maira</small><h2>Talep özeti</h2></div>
      </div>
      <div aria-live="polite" aria-busy={!summary}>
        {!summary && <p>Ayrıntılar belirleniyor…</p>}
        {!!summary?.rows.length && <dl>
          {summary.rows.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>}
        {question && (
          <fieldset>
            <legend>{question.prompt}</legend>
            <div className={styles.chips}>
              {question.choices.map(({ label, text }) => (
                <button key={label} type="button" onClick={() => append(text)}>{label}</button>
              ))}
            </div>
            <p>İsterseniz bu adımı geçebilirsiniz.</p>
          </fieldset>
        )}
        {summary?.note && <p>{summary.note}</p>}
      </div>
    </aside>
  );
}

export function HomeComposer({ children }: { children: ReactNode }) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const query = text.trim();
  const active = query.length > 0;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 152) + "px";
  }, [text]);

  function update(value: string) {
    if (!active && value.trim()) window.dispatchEvent(new Event("talepo:home-typing"));
    setText(value);
  }

  function applySuggestion(value: string) {
    update(value);
    textareaRef.current?.focus({ preventScroll: true });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = textareaRef.current?.value.trim() ?? query;
    router.push(value ? `/talep?query=${encodeURIComponent(value)}` : "/talep");
  }

  return (
    <form id="home-request" action="/talep" method="get" onSubmit={onSubmit}
      className={styles.layout} data-active={active}>
      <div className={styles.copy}>
        {children}
        <div className="talepo-composer-enter">
          <div data-talepo-composer-anchor="true" className={styles.field}>
            <Pencil aria-hidden size={18} />
            <textarea ref={textareaRef} rows={1} name="query" value={text}
              aria-label="Ne arıyorsunuz?" placeholder="Neye ihtiyacınız var?"
              onChange={e => update(e.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }} />
            {active && <button type="button" className={styles.clear} aria-label="Talep metnini temizle"
              onClick={() => applySuggestion("")}><X aria-hidden size={18} /></button>}
            <button type="submit" className={styles.continue} aria-label={active ? "Talebi incele" : "Devam et"}>
              <span>{active ? "Talebi incele" : "Devam et"}</span><ArrowRight aria-hidden size={17} />
            </button>
          </div>
          {!active && <div className={styles.chips} role="group" aria-label="Örnek talepler">
            {examples.map(({label, text: example, icon: Icon}) => (
              <button key={label} type="button" onClick={() => applySuggestion(example)}>
                <Icon size={16} aria-hidden />{label}
              </button>
            ))}
          </div>}
        </div>
      </div>
      {active && <MairaPreview query={query} append={answer =>
        applySuggestion(query + (/[.!?]$/.test(query) ? " " : ". ") + answer)} />}
    </form>
  );
}
