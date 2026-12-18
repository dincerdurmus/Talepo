import { formatBudgetDigits } from "@/lib/request-composer/v2/answer-apply-plan";

// Group only a TL amount or the two ends of a range. Free-form answers
// ("50 bin", "Teklifleri görmek istiyorum" etc.) must stay editable as text.
const amount = /^(\s*₺?\s*)(\d[\d.]*(?:[ \u00a0\u202f]\d{3})*(?:,\d*)?)(\s*(?:TL|₺|TRY)?\s*)$/iu;

export function groupChatBudget(raw: string): string {
  const parts = raw.split(/([-–—])/u);
  if (parts.length > 3 || parts.some((part, i) => i !== 1 && part.trim() && !amount.test(part))) return raw;
  return parts.map(part => part.replace(amount, (_, prefix, number, suffix) =>
    prefix + formatBudgetDigits(number) + suffix)).join("");
}

// Keep the caret beside the same digit when separators move. Forward delete
// skips over a reinserted dot so the next keypress can reach the following digit.
export function formatChatBudgetInput(field: HTMLTextAreaElement, event: Event): string {
  const raw = field.value;
  if ((event as InputEvent).isComposing) return raw;
  const next = groupChatBudget(raw);
  if (raw === next || (field.maxLength > 0 && next.length > field.maxLength)) return raw;

  function position(offset: number) {
    if (offset === raw.length) return next.length;
    let left = raw.slice(0, offset).replace(/[.\s]/g, "").length;
    let index = 0;
    while (index < next.length && left > 0) {
      if (!/[.\s]/.test(next[index])) left--;
      index++;
    }
    if ((event as InputEvent).inputType === "deleteContentForward" || /[.\s]/.test(raw[offset - 1] ?? "")) {
      while (index < next.length && /[.\s]/.test(next[index])) index++;
    }
    return index;
  }
  const start = position(field.selectionStart);
  const end = position(field.selectionEnd);
  const direction = field.selectionDirection;
  field.value = next;
  field.setSelectionRange(start, end, direction);
  return next;
}
