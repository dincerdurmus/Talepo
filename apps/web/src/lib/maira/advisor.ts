export type AdvisorInput = {
  text: string;
  category: string;
  city?: string;
  district?: string;
  quantity?: string;
  details: string;
  delivery?: string;
  product?: string;
  budget?: string;
  answers: { question: string; answer: string }[];
};

export type HistorySummary = {
  count: number;
  days: number;
  budget: number | null;
  first: number | null;
  agreed: number;
  discount: number | null;
  negotiated: number;
  low: number;
  high: number;
};

export type AdvisorGuide = {
  heading: string;
  reason: string;
  check: string;
  alternative: string;
  spec: string;
  question: string;
  choices: string[];
  guidance?: string[];
};

export type AdvisorReport = {
  guide: AdvisorGuide;
  history: HistorySummary | null;
  historyUnavailable: boolean;
};

// Preserve a technical description separately from the conditional alternative.
// Never extract anything from the model's suggested size or alternative quote.
export function originalBagDetails(text: string, product?: string) {
  if (product !== "ip-sapli-karton-veya-kraft-canta") return "";
  const source = text.toLocaleLowerCase("tr-TR");
  const sizes = [...source.matchAll(/(?:^|[^\d.,])(\d{1,4}(?:[.,]\d{1,2})?)\s*[×x*]\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*[×x*]\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(cm|mm)\b/gu)];
  const papers = [...source.matchAll(/\b(\d{2,3})\s*(?:gram|gr|g)(?:\s*\/\s*m[2²])?\s+(kuşe|kraft|bristol|karton)/gu)];
  const parts: string[] = [];
  if (sizes.length === 1) parts.push(sizes[0].slice(1,4).join(" × ")+" "+sizes[0][4]);
  if (papers.length === 1) parts.push(papers[0][1]+" g "+papers[0][2]);
  if (/(?:^|\s)ip saplı\s/u.test(source)) parts.push("ip saplı");
  return parts.join(" · ");
}
