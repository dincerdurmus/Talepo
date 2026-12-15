/**
 * Split free-text request description into lead, supporting body,
 * structured lines, and trailing “teklifte beklenenler” copy.
 * Presentation only — does not invent product data.
 */
export type EditorialRequestParts = {
  lead: string;
  body: string;
  textCriteria: string[];
  expectations: string | null;
};

const EXPECTATION_RE =
  /^(teklifte|teklifinizde|teklifte beklenen|lütfen teklifte|teklif metninde)/i;

// Compare complete values only. A qualifier such as “tek renk, mat” must
// survive even when “tek renk” is already displayed as a field.
function criterionKey(value: string) {
  return value.normalize("NFC").toLocaleLowerCase("tr-TR").trim()
    .replace(/[:：]/g, " ").replace(/\s+/g, " ").replace(/[.;]$/, "")
    .replace(/^(konum|teslimat yeri|şehir) /, "yer ");
}

export function splitEditorialRequestDescription(
  text: string,
  shown: readonly { label: string; value: string }[] = [],
): EditorialRequestParts {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const seen = new Set(shown.flatMap(({ label, value }) =>
    [criterionKey(value), criterionKey(`${label} ${value}`)]));
  const textCriteria: string[] = [];
  const paragraphs: string[] = [];

  for (const line of lines) {
    if (/^([•\-–*]|\d+[.)])\s+/.test(line)) {
      const item = line.replace(/^([•\-–*]|\d+[.)])\s+/, "");
      const key = criterionKey(item);
      if (!seen.has(key)) textCriteria.push(item);
      seen.add(key);
      continue;
    }
    paragraphs.push(line);
  }

  if (paragraphs.length === 0) {
    return {
      lead: "",
      body: "",
      textCriteria,
      expectations: null,
    };
  }

  let expectations: string | null = null;
  const remaining = [...paragraphs];
  const last = remaining[remaining.length - 1];
  if (remaining.length > 1 && last && EXPECTATION_RE.test(last)) {
    expectations = remaining.pop() ?? null;
  }

  const lead = remaining[0] ?? "";
  const body = remaining.slice(1).join("\n\n");

  return { lead, body, textCriteria, expectations };
}
