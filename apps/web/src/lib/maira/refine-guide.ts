import type { AdvisorGuide, AdvisorInput } from "./advisor";

type Detail = Pick<AdvisorGuide, "reason" | "check" | "alternative" | "spec">;
export const fold = (s: string) => s.toLocaleLowerCase("tr-TR").replaceAll("ı", "i")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

function fixedPreference(text: string): boolean {
  return /\b(?:olcu\w*|ebat\w*|boyut\w*)\s+(?:kesin|sabit|degismesin|degistirm|degisemez|aynen|esnemez|zorunlu|sart)/.test(text)
    || /\b(?:kucult\w*me\w*|alternatif\w* (?:istem\w*|olmaz|onerm\w*|olmasin|gerek yok)|aynen kalsin|ilk tercihim|tam (?:bu|olarak)|bu sekilde istiyorum|kesinlikle|degisiklik istem\w*|degistirme\w*|en az \d+)\b/.test(text);
}

export function keepOriginal(input: AdvisorInput): boolean {
  return fixedPreference(fold([input.text, input.details, ...input.answers.map(a => a.answer)].join(" ")));
}

export const bagQuestion = "Çantaya ne koyacaksınız?";
export const bagSpec = "Baskı yerleşimini kontrol edip varsa hazırlık ve bıçak ücretlerini ayrıca belirtin.";
const bagNotes = new Map([
  ["evrak veya dosya", "Dosya köşelerine ve saplara yeterli boşluk kaldığını numuneyle teyit edin."],
  ["kutulu urun", "Kutu için kullanılabilir iç taban ölçüsünü ve taşıma kapasitesini belirtin."],
  ["tekstil urunu", "Paketli ürün için kullanılabilir iç hacmi, sap ve taban dayanımını teyit edin."],
]);

/** Only a listed answer can select a prepared check. No free text is ever
 * copied into a vendor message or treated as evidence for a price or fit. */
export function refineGuide(input: AdvisorInput, guide: AdvisorGuide, answer: string): Detail | null {
  const value = fold(answer);
  const fixed = keepOriginal(input);
  const base = { reason: guide.reason, alternative: fixed ? "" : guide.alternative, spec: guide.spec };
  if (fixedPreference(value) || /^(?:hayir|yok|istemiyorum|kalsin)\b/.test(value)) return {
    ...base,
    alternative: "",
    check: "İlk tercihiniz kalsın. Firmadan, bu koşullarda toplam fiyata nelerin dâhil olduğunu açıklamasını isteyebiliriz.",
  };
  const chosen = guide.choices.findIndex(option => fold(option) === value);
  const check = guide.guidance?.[chosen];
  if (!check) return null;
  const note = guide.question === bagQuestion && input.category === "printing" ? bagNotes.get(value) : undefined;
  if (input.category === "automotive" && value === "yalnizca parca") {
    return { ...base, check, alternative: "" };
  }
  return { ...base, check, spec: note ? note + " " + bagSpec : guide.spec };
}
