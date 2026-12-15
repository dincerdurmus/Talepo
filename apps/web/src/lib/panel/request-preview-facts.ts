type Fact = { label: string; value: string };

function key(label: string) {
  const name = label.trim().toLocaleLowerCase("tr-TR");
  if (["ölçü", "çanta ölçüsü"].includes(name)) return "Ölçü";
  if (["şehir / teslimat yeri", "konum", "teslimat yeri"].includes(name)) return "Konum";
  if (["miktar", "satın alma miktarı ve birimi"].includes(name)) return "Miktar";
  if (name === "bütçe") return "Bütçe";
  if (name === "baskı") return "Baskı";
  return name;
}

function identity({ label, value }: Fact) {
  const type = key(label);
  let text = value.trim().replace(/\s+/g, " ");
  if (type === "Bütçe" && /^(?:₺\s*[\d.,]+|[\d.,]+\s*TL)$/.test(text)) {
    text = text.replace(/₺|TL|\s/g, "") + " TL";
  }
  return JSON.stringify([type, text]);
}

export function uniqueFacts<T extends Fact>(facts: T[]) {
  const seen = new Set<string>();
  return facts.filter(fact => {
    const id = identity(fact);
    if (!fact.value.trim() || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function criterion(line: string) {
  const match = /^([^:]+):\s*(.+)$/.exec(line);
  return match ? [{ label: match[1].trim(), value: match[2].trim() }] : [];
}

// Only the composer's generated bullet block is eligible for shortening.
export function previewDescription(text: string, facts: Fact[]) {
  const shown = new Set(facts.map(identity));
  return text.split("\n").filter(line => {
    if (!line.startsWith("• ")) return true;
    const [fact] = criterion(line.slice(2));
    return !fact || !shown.has(identity(fact));
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function offerFacts(fields: Fact[], lines: string[], city: string | null) {
  const priority = ["Miktar", "Ölçü", "Baskı", "Konum"];
  const facts = uniqueFacts([...fields, ...lines.flatMap(criterion)]);
  if (city && !facts.some(f => key(f.label) === "Konum")) facts.push({ label: "Konum", value: city });
  const result: Fact[] = [];
  for (const label of priority) {
    const match = facts.find(f => key(f.label) === label);
    if (match) result.push({ label, value: match.value });
  }
  return [...result, ...facts.filter(f => !priority.includes(key(f.label)))].slice(0, 4);
}
