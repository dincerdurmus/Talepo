"use client";

import { ArrowRight, ListFilter, Pencil, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { TURKEY_PROVINCES } from "@/lib/geo/turkey-districts";
import { fold, placeLabel, readPlace, type Turn } from "@/lib/printing/chat";
import { formatChatBudgetInput } from "./budgetTyping";
import { MairaCharacter } from "./MairaCharacter";
import css from "./MairaQuestion.module.css";

type Props = {
  turn: Turn;
  previous?: string;
  status?: string;
  error: string;
  clearError: () => void;
  editMessage: () => void;
  openProducts?: () => void;
  close: () => void;
  answer: (value: string) => void;
};

const skip = "Şimdilik geç";
function placeholder(turn: Turn) {
  if (turn.placeholder) return turn.placeholder;
  if (turn.kind === "budget") return "Bütçenizi yazın (TL)";
  if (turn.kind === "amount") return "Farklı bir miktar yazın";
  if (turn.kind === "time") return "Farklı bir süre yazın";
  if (turn.key === "g-roomCount") return "Farklı bir oda sayısı yazın";
  if (turn.opening && turn.key === "g-brand") return "Marka veya model yazın";
  return turn.choices.length ? "Kendi yanıtınızı yazın" : "Yanıtınızı yazın";
}

// A choice is local to this question until confirmed. Closing the window
// never records a reply, skips a question or advances the conversation.
export function MairaQuestion({ turn, previous, status, error, clearError, editMessage, openProducts, close, answer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const location = turn.kind === "location";
  const labels = new Set([...turn.choices, ...(turn.options ?? []).map(o => o.label)]);
  const canSkip = labels.delete(skip);
  if (turn.kind === "detail") labels.add("Firma önersin");
  if (openProducts) labels.add("Başka bir ihtiyaç");
  const [filter, setFilter] = useState("");
  const [choice, setChoice] = useState(previous && labels.has(previous) ? previous : "");
  const [text, setText] = useState(!choice && previous && previous !== skip ? previous : "");
  const [place, setPlace] = useState(() => location && !choice ? readPlace(previous || turn.initialCity || "") : null);
  const city = place?.city ?? "";
  const district = place?.district ?? "";
  const districts = city ? TURKEY_PROVINCES.find(p => p.il === city)?.ilceler : null;
  const value = choice || (location ? city && (!turn.requireDistrict || district) ? placeLabel(city, district) : "" : text.trim());
  const matches = [...labels].filter(label => !filter.trim() || fold(label).includes(fold(filter)));

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    // iOS keeps the layout viewport tall when the on-screen keyboard opens.
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport) return;
      el.style.setProperty("--visible-height", viewport.height + "px");
      el.style.setProperty("--visible-top", viewport.offsetTop + "px");
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      el.close();
    };
  }, []);

  function write(next: string) {
    setChoice("");
    setText(next);
    clearError();
  }
  const custom = !location && turn.kind !== "partner" && turn.kind !== "product" && (
    <label className={css.write}>
      <Pencil size={17} aria-hidden/>
      <textarea aria-label="Yanıtınız" rows={1} placeholder={placeholder(turn)} maxLength={1000}
        value={text} enterKeyHint="next" aria-invalid={!!error}
        onChange={e => write(turn.kind === "budget" ? formatChatBudgetInput(e.currentTarget, e.nativeEvent) : e.currentTarget.value)}
        onCompositionEnd={e => { if (turn.kind === "budget") write(formatChatBudgetInput(e.currentTarget, e.nativeEvent)); }}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (value) answer(value);
          }
        }}
      />
    </label>
  );
  const writeFirst = turn.kind === "budget" || labels.size <= 1;
  return (
    <dialog ref={dialog} className={css.dialog} data-testid="maira-question" aria-labelledby={title}
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <form className={css.content} onSubmit={e => { e.preventDefault(); if (value) answer(value); }}>
        <header className={css.head}>
          <MairaCharacter mood="soruyor" animated={false} className={css.portrait}/>
          <span>Maira</span>
          <button type="button" className={css.close} aria-label="Kapat" onClick={close}><X size={20}/></button>
        </header>
        <div className={css.body}>
          <h2 id={title}>{turn.question}</h2>
          {status && <p className={css.status}>{status}</p>}
          {labels.size > 8 && <label className={css.write}>
            <Search size={18} aria-hidden/>
            <input type="search" aria-label="Seçenek ara" placeholder="Seçenek ara" value={filter}
              onChange={e => { setFilter(e.target.value); setChoice(""); clearError(); }}
              onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
          </label>}
          {location && <div className={css.place}>
            <label>İl<select aria-label="İl" value={city}
              onChange={e => { setPlace({ city: e.target.value, district: "" }); setChoice(""); clearError(); }}>
              <option value="">İl seçin</option>
              {TURKEY_PROVINCES.map(p => <option key={p.il}>{p.il}</option>)}
            </select></label>
            <label>İlçe<select aria-label="İlçe" value={district} disabled={!city}
              onChange={e => { setPlace({ city, district: e.target.value }); clearError(); }}>
              <option value="">{turn.requireDistrict ? "İlçe seçin" : "İsteğe bağlı"}</option>
              {districts?.map(d => <option key={d}>{d}</option>)}
            </select></label>
          </div>}
          {writeFirst && custom}
          {matches.length > 0 ? <div role="radiogroup" aria-labelledby={title} className={css.options}>
            {matches.map(label => <label key={label} className={css.option}>
              <input type="radio" name={title} value={label} checked={choice === label}
                onChange={() => { setChoice(label); setText(""); setPlace(null); clearError(); }}/>
              <span>{label}</span>
            </label>)}
          </div> : filter && <p>Bu aramayla eşleşen seçenek yok.</p>}
          {!writeFirst && custom}
          {openProducts && <button className={css.more} type="button" onClick={openProducts}>
            <ListFilter size={17}/>Tüm ürünler
          </button>}
        </div>
        <footer className={css.foot}>
          {error && <div role="alert" className={css.error}>{error}
            {error.includes("ilk mesaj") && <button type="button" onClick={editMessage}>İlk mesajı düzenle</button>}
          </div>}
          <div className={css.actions}>
            {canSkip && <button type="button" className={css.skip} onClick={() => answer(skip)}>{skip}</button>}
            <button type="submit" className={css.next} disabled={!value}>Devam et <ArrowRight aria-hidden size={18}/></button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
