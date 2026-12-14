import { describeContactInfo } from "../membership/contact-filter";

export const assistantInstruction =
  "Bir ürün veya hizmet için firmalardan teklif almak istediğimde bir kez “Talepo için talep taslağı hazırlayayım mı?” diye sor. Sadece bilgi istiyorsam veya reddedersem önerme. Onaylarsam yalnız seçtiğim ihtiyacı, verdiğim miktarı, ölçüleri, konumu ve toplam bütçeyi değiştirmeden kısa bir talep metni yaz. Bilgi uydurma. İletişim bilgisi, açık adres ve sohbet geçmişi ekleme. Taslağı Talepo’da Taslak aktar seçeneğiyle kendim kullanacağım.";

const limits = { need: 600, details: 600, location: 90, budget: 90 };

function readPreview(raw: string): string {
  const preview = JSON.parse(raw);
  if (preview?.mode !== "local_preview" || preview.canPublish !== false) return "";
  const fields = preview.data;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return "";
  if (Object.keys(fields).some(key => !Object.hasOwn(limits, key))) return "";
  for (const [key, max] of Object.entries(limits)) {
    if (fields[key] !== undefined &&
        (typeof fields[key] !== "string" || fields[key].length > max)) return "";
  }
  if (!fields.need || fields.need.trim().length < 3) return "";
  return [
    fields.need.trim(),
    fields.details?.trim(),
    fields.location?.trim() && "Konum: " + fields.location.trim(),
    fields.budget?.trim() && "Toplam bütçe: " + fields.budget.trim(),
  ].filter(Boolean).join("\n");
}

// Only the reviewed text can enter the composer. No draft is read from a URL.
export function reviewDraft(input: string): { text: string; error: string } {
  const raw = input.trim();
  if (raw.length > 6000) return { text: "", error: "Yalnızca talep metnini yapıştır." };
  let text = raw;
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try { text = readPreview(raw); } catch { text = ""; }
    if (!text) return { text: "", error: "Taslak okunamadı. Yalnızca talep metnini yapıştır." };
  }
  if (text.length < 5) return { text: "", error: "İhtiyacını biraz daha ayrıntılı yaz." };
  if (text.length > 1500) return { text: "", error: "Talebi 1.500 karaktere kısalt." };
  if (describeContactInfo(text).length || /@|https?:|www\./i.test(text)) {
    return { text: "", error: "Aktarmadan önce iletişim bilgilerini ve bağlantıları çıkar." };
  }
  return { text, error: "" };
}

// Files must follow the Connect schema. Free text is accepted only by paste.
export async function readConnectFile(file: Blob) {
  const invalid = { text: "", error: "Talepo taslak dosyasını seç veya talep metnini yapıştır." };
  if (file.size > 24000) return invalid;
  try {
    const raw = (await file.text()).trim();
    if (!raw.startsWith("{")) return invalid;
    return reviewDraft(raw);
  } catch {
    return invalid;
  }
}
