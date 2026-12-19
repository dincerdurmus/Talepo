"use client";

import { Check, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import {
  chatReview, normalizedReply, replyOf, saveReply, type Conversation, type Turn,
} from "@/lib/printing/chat";
import { optionValue, refreshQuestions } from "@/lib/printing/general-questions";
import { normalizeUserNote, USER_NOTE_MAX_LENGTH } from "@/lib/request/user-note";
import css from "./ChatDetails.module.css";

type Props = {
  conversation: Conversation;
  note: string;
  onSave: (updated: Conversation, note: string) => void;
};

// Seeded facts are edited in the summary, never as additional preferences.
export function detailTopics(conversation: Conversation): Turn[] {
  const replies = conversation.replies.filter(r => r.prompt.optional && !r.seeded && !r.original);
  const review = chatReview(conversation);
  const pending = review.required?.guided ? conversation.general : review.optional;
  const prompts = [...replies.map(r => r.prompt), ...pending];
  // The apartment contract's two short choices go above the text field.
  return prompts.sort((a, b) => Number(a.key === "g-neighborhoods") - Number(b.key === "g-neighborhoods"));
}

function currentAnswer(s: Conversation, t: Turn) {
  const value = replyOf(s, t.key);
  return value && optionValue(t, value) !== "skip_optional" ? value : "";
}

function changeAnswer(s: Conversation, t: Turn, value: string) {
  if (value.trim()) {
    const answer = normalizedReply(t, value);
    return answer ? saveReply(s, t, answer) : null;
  }
  if (!replyOf(s, t.key)) return s;
  if (t.guided) return saveReply(s, t, "Şimdilik geç");
  // Prune dependent print answers using the same rules as the conversation.
  // Clearing a field must not invent an answer or persist a skip.
  const next = t.kind === "detail" ? saveReply(s, t, "Şimdilik geç") : s;
  return refreshQuestions({ ...next, replies: next.replies.filter(r => r.prompt.key !== t.key) }, t);
}

export function ChatDetails({ conversation, note, onSave }: Props) {
  const [draft, setDraft] = useState(conversation);
  const [extra, setExtra] = useState(note);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const initial = useMemo(() => detailTopics(conversation).map(t => t.key), [conversation]);
  const prompts = useMemo(() => {
    // Keep the active control still while picking an answer. Dependencies
    // can add or remove rows, but never move an answer to the top on tap.
    const rank = (t: Turn) => initial.includes(t.key) ? initial.indexOf(t.key) : initial.length;
    return detailTopics(draft).sort((a, b) => rank(a) - rank(b));
  }, [draft, initial]);

  function choose(t: Turn, value: string) {
    const next = changeAnswer(draft, t, value);
    if (!next) {
      setError(t.label + " yanıtını kontrol edin.");
      return;
    }
    const remaining = new Set(detailTopics(next).map(q => q.key));
    setInputs(old => Object.fromEntries(Object.entries(old).filter(([key]) => key !== t.key && remaining.has(key))));
    setError("");
    setDraft(next);
  }

  function save() {
    let updated = draft;
    // Parse free text once on save, never on every keystroke. Recheck which
    // controls still apply if a previous answer changed the question plan.
    for (const t of prompts) {
      if (!Object.hasOwn(inputs, t.key)) continue;
      const active = detailTopics(updated).find(q => q.key === t.key);
      if (!active) continue;
      const next = changeAnswer(updated, active, inputs[t.key]);
      if (!next) {
        setError(t.key === "g-quantity" ? "Miktarı birimiyle yazın. Örneğin 2 adet." : t.label + " yanıtını kontrol edin.");
        return;
      }
      updated = next;
    }
    onSave(updated, normalizeUserNote(extra));
  }

  return <div className={css.details}>
    {prompts.length > 0 && <p className={css.intro}>
      Size uygun teklifler için tercihlerinizi seçin. İstemediğiniz soruyu atlayabilirsiniz.
    </p>}
    {prompts.map(t => {
      const choices = [...new Set([...t.choices, ...(t.options ?? []).map(o => o.label)])]
        .filter(label => optionValue(t, label) !== "skip_optional");
      const answer = currentAnswer(draft, t);
      const typing = Object.hasOwn(inputs, t.key) || Boolean(answer && !choices.includes(answer));
      const inline = choices.length < 2;
      return <fieldset className={css.question} key={t.key} data-detail-key={t.key}>
        <legend>{t.question}</legend>
        <div className={css.choices}>
          {choices.length > 8 ? <select aria-label={t.label} className={css.field}
            value={typing ? "" : answer} onChange={e => choose(t, e.target.value)}>
            <option value="">Seçim yapın</option>
            {choices.map(c => <option key={c} value={c}>{c}</option>)}
          </select> : choices.map(c => {
            const selected = !typing && c === answer;
            return <button type="button" key={c} className={css.pick} aria-pressed={selected}
              onClick={() => choose(t, selected ? "" : c)}>{c}</button>;
          })}
          {!inline && !typing && <button className={css.write} type="button"
            aria-label={t.label + " için kendi yanıtımı yaz"} onClick={() => setInputs({ ...inputs, [t.key]: "" })}>
            <Pencil size={14} aria-hidden/> Kendim yazayım
          </button>}
        </div>
        {(typing || inline) && <input className={css.field} aria-label={t.question}
          placeholder={t.key === "g-quantity" ? "Örn. 2 adet" : "Yanıtınızı yazın"}
          maxLength={1000} value={inputs[t.key] ?? (typing ? answer : "")}
          onChange={e => { setError(""); setInputs({ ...inputs, [t.key]: e.target.value }); }}/>}
      </fieldset>;
    })}
    <label className={css.note}>Eklemek istediğiniz bir not var mı?
      <textarea className={css.field} rows={2} maxLength={USER_NOTE_MAX_LENGTH}
        placeholder="Firmalara iletmek istediğiniz ayrıntıları yazın."
        value={extra} onChange={e => setExtra(e.target.value)}/>
    </label>
    <div className={css.footer}>
      {error && <p role="alert">{error}</p>}
      <button type="button" className={css.save} onClick={save}>Tercihleri kaydet <Check size={18} aria-hidden/></button>
    </div>
  </div>;
}
