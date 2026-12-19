import { products } from "@/lib/printing/catalog";
import {
  begin, chatReview, chosen, needDescription, normalizedReply, placeLabel, replyOf, requestFormDraft, saveReply,
  type Conversation, type Turn,
} from "@/lib/printing/chat";
import { readSelectedCategory } from "@/lib/printing/general-handoff";
import { canonicalKey, generalAnswers } from "@/lib/printing/general-questions";
import { readPrintingHandoff, type PrintingHandoff } from "@/lib/printing/handoff";
import { getCategoryById } from "@/lib/request-category-engine";
import type { RequestDraftSnapshot } from "./request-draft";
import { isFieldCompatibleWithCategory } from "./request-transition";
import { syncFromBrowse } from "./sync";
import { isAnySentinel } from "./types";

export type ChatSnapshot = RequestDraftSnapshot & {
  printingHandoff?: PrintingHandoff | null;
  chatSubcategory?: string | null;
  chatAnswers?: ReturnType<typeof captureChat>;
};

type Pair = [key: string, value: string];

// Save answers only. Prompts, controls, advisor reports and credit state never come from storage.
export function captureChat(s: Conversation) {
  const selection = s.categorySelected && s.category ? {
    category: s.category, subcategory: s.source?.subcategorySlug ?? null,
    fields: generalAnswers({ ...s, replies: [] }).map(({key, value}): Pair => [key, value]),
  } : undefined;
  return {
    text: s.text, selection,
    replies: s.replies.filter(r => !r.prompt.key.startsWith("advice:")).map(({prompt, answer}): Pair => [prompt.key, answer]),
  };
}

function validText(value: unknown, max = 1000): value is string {
  return typeof value === "string" && value.length <= max && !!value.trim();
}

function validPairs(rows: unknown): rows is Pair[] {
  return Array.isArray(rows) && rows.length <= 100 &&
    rows.every(row => Array.isArray(row) && row.length === 2 && validText(row[0], 100) && validText(row[1])) &&
    new Set(rows.map(([key]) => key)).size === rows.length;
}

function apply(s: Conversation, prompt: Turn, value: string) {
  const answer = normalizedReply(prompt, value);
  if (!answer) return null;
  if (replyOf(s, prompt.key) === answer) return s;
  const next = saveReply(s, prompt, answer);
  return replyOf(next, prompt.key) === answer ? next : null;
}

function available(s: Conversation) {
  const { required, optional } = chatReview(s);
  const basics = required?.guided ? [s.placePrompt, s.budgetPrompt] : required?.opening ? [s.placePrompt] : [];
  return [...(required ? [required] : []), ...basics, ...optional, ...s.replies.map(r => r.prompt)];
}

// A saved answer may be an edit of a value parsed from the original sentence.
// Replay against today's planner so a field removed by an earlier answer cannot reappear.
function replay(initial: Conversation, rows: Pair[]) {
  let s = initial;
  const pending = new Map(rows);
  // Older chats requested a description even when the first message named
  // the item. Reinterpret that answer before replaying location and budget.
  if (!s.category && !chosen(s) && pending.has(needDescription.key) && chatReview(s).required?.kind !== "product") {
    const next = apply(s, needDescription, pending.get(needDescription.key)!);
    if (!next || next.blocked) return null;
    s = next;
    pending.delete(needDescription.key);
  }
  while (pending.size) {
    const prompts = available(s);
    const key = [...pending.keys()].find(k => prompts.some(p => p.key === k));
    const prompt = prompts.find(p => p.key === key);
    if (!prompt) return null;
    const next = apply(s, prompt, pending.get(prompt.key)!);
    if (!next || next.blocked) return null;
    s = next;
    pending.delete(prompt.key);
  }
  return rows.every(([k, v]) => replyOf(s, k) === v) ? s : null;
}

// Older snapshots stored form fields. Match only fields offered for this product,
// and leave unanswered questions open instead of choosing the first option.
function legacy(initial: Conversation, d: ChatSnapshot, print?: PrintingHandoff) {
  const fields = new Map<string, string>();
  for (const a of d.canonicalAnswers ?? []) {
    if (a.kind === "ANY") fields.set(a.key, "Fark etmez");
    if (a.kind === "VALUE" && validText(a.value)) fields.set(a.key, a.value);
  }
  for (const values of [d.manualValues, d.commonDraft]) {
    for (const [key, value] of Object.entries(values ?? {})) if (validText(value)) fields.set(key, value);
  }
  const place = d.realEstateDraft;
  if (initial.category === "real-estate" && place?.il && place.ilce) {
    const city = placeLabel(place.il, place.ilce);
    if (!fields.has("city") || fields.get("city") === city) {
      fields.set("city", city);
      if (place.mahalleler?.length) fields.set("neighborhoods", place.mahalleler.join(", "));
    }
  }
  const details = new Map<string, string>();
  if (print) {
    const { job, district } = print;
    const budget = d.printingHandoff?.budget;
    if (!fields.has("budget") && validText(budget)) fields.set("budget", budget);
    fields.set("quantity", job.quantity.toLocaleString("tr-TR") + " " + job.unit);
    fields.set("city", placeLabel(job.city, district ?? ""));
    fields.set("delivery", job.days + " gün");
    for (const row of print.details.split("\n").filter(Boolean)) {
      if (row === "Ürün · " + chosen(initial)?.name) continue;
      const i = row.indexOf(" · ");
      if (i < 1) return null;
      details.set(row.slice(0, i), row.slice(i + 3));
    }
  }

  let s = initial;
  const done = new Set<string>();
  for (;;) {
    const prompts = [...available(s), s.placePrompt, s.budgetPrompt];
    const prompt = prompts.find(t => !done.has(t.key) && (
      t.kind === "partner" ? !!print : t.kind === "detail" ? details.has(t.label) : fields.has(canonicalKey(t))
    ));
    if (!prompt) break;
    done.add(prompt.key);
    const value = prompt.kind === "partner" ? prompt.choices[print?.job.allowPartner ? 1 : 0] :
      prompt.kind === "detail" ? details.get(prompt.label) : fields.get(canonicalKey(prompt));
    if (!validText(value)) return null;
    const display = prompt.options?.find(o => o.value === value)?.label ??
      (isAnySentinel(value) || value === "no_preference" ? "Fark etmez" : value);
    const next = apply(s, prompt, display);
    if (!next || next.blocked) return null;
    if (prompt.kind === "detail") details.delete(prompt.label);
    s = next;
  }
  return details.size ? null : s;
}

export function restoreChat(snapshot: ChatSnapshot, activeIds?: string[]): Conversation | null {
  try {
    const d = snapshot;
    if (!validText(d.text, 5000)) return null;
    const saved = d.chatAnswers;
    if (saved !== undefined && (!saved || !validText(saved.text, 5000) || !validPairs(saved.replies))) return null;
    const text = saved?.text ?? d.text;
    const print = readPrintingHandoff(d.printingHandoff);
    if (print === null || (print && print.text.trim() !== d.text.trim())) return null;
    const allowed = (id: string) => validText(id, 100) && getCategoryById(id)?.id === id && (!activeIds || activeIds.includes(id));
    const locked = d.categoryLockedByUser ? d.categoryOverride : undefined;
    if (locked && !allowed(locked)) return null;
    const selection = saved ? saved.selection :
      (!print && locked ? { category: locked, subcategory: d.chatSubcategory ?? null, fields: [] } : undefined);
    let state;
    if (selection !== undefined) {
      if (!selection || !allowed(selection.category) || (locked && selection.category !== locked) ||
          !validPairs(selection.fields) || (selection.subcategory !== null && !validText(selection.subcategory, 120))) return null;
      state = readSelectedCategory(text, selection.category, selection.subcategory);
      for (const [key, value] of selection.fields) {
        if (!/^[a-z][a-z0-9_]*$/i.test(key) || key in Object.prototype ||
            !Object.hasOwn(state.fields, key) || ["budget", "city", "district", "title", "quantity", "delivery"].includes(key) ||
            !isFieldCompatibleWithCategory(key, selection.category)) return null;
        state = syncFromBrowse(state, {key, value, isAny: value === "no_preference"}).state;
      }
    }
    const product = print && products.find(p => p.id === print.job.productId);
    if (print && (!product || !allowed("printing") || (locked && locked !== "printing"))) return null;
    const first = begin(text, product, state);
    if (first.blocked) return null;
    const s = saved ? replay(first, saved.replies) : legacy(first, d, print);
    if (!s) return null;
    const category = chosen(s) ? "printing" : s.category;
    if ((category && !allowed(category)) || (locked && category !== locked)) return null;
    const draft = chatReview(s).draft;
    if (text !== d.text && (!draft || requestFormDraft(draft).text !== d.text)) return null;
    if (print) {
      const job = draft?.job, prior = print.job;
      if (!job || job.productId !== prior.productId || job.quantity !== prior.quantity || job.unit !== prior.unit ||
        job.city !== prior.city || draft.district !== print.district || job.days !== prior.days ||
        job.allowPartner !== prior.allowPartner || job.smallestLot !== prior.smallestLot ||
        job.operations.length !== prior.operations.length || !prior.operations.every(op => job.operations.includes(op))) return null;
    }
    return s;
  } catch {
    // A corrupt or obsolete local draft must not interrupt a fresh request.
    return null;
  }
}
