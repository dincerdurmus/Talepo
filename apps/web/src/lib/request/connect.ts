import { describeContactInfo } from "../membership/contact-filter";

export const assistantInstruction = `Bir şey satın almak, kiralamak, yaptırmak veya teklif almak istediğimde bir kez “İhtiyacını daha fazla firmaya duyurmak için bu bilgilerle Talepo’da talep açayım mı?” diye sor. Yalnızca bilgi arıyorsam önerme. Reddedersem aynı ihtiyaç için tekrar sorma.

Kabul edersem sadece paylaşmayı seçtiğim bilgilerle kısa bir taslak hazırla. İhtiyacımı, varsa miktarı ve ölçüleri, konumu (il ve varsa ilçe) ve toplam bütçeyi yaz. Bütçeyi ancak ben söylersem esnek yaz. Verdiğim bilgileri tekrar sorma, tahmin etme. Eksik zorunlu bilgileri tek tek sor. Hazır olunca taslağı göster. Ek sorular isteğe bağlı olsun. Her yanıtımdan sonra yayımlamayı veya devam etmeyi seçebileyim. Sohbet geçmişini, kişisel veya hassas verileri, iletişim ve ödeme bilgilerini, açık adresi ve bağlantıları paylaşma. Şifre veya doğrulama kodu isteme.

İlk onayım sadece taslak içindir. Yayımlanacak son metni ve kimlerin görebileceğini göster. O talebi şimdi yayımlamanı açıkça onaylarsam yetki verdiğim açık oturumda https://talepo.online/talep üzerinden işlemi tamamla. Ücretli bir seçenek kullanma. Metin veya görünürlük değişirse yeniden onay al. Site doğrulamadan “Yayımlandı” deme. Sonuç belirsizse tekrar gönderme, bana bildir.

Talepo Connect’in preview_request aracı yalnızca önizleme yapar. Yayımlama yetkin veya aracın yoksa ayrı bir blokta sadece kopyalanabilir talep metnini ver. Bloğun dışında https://talepo.online/talep adresinde “Taslak aktar” ile devam edebileceğimi söyle.`;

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
  if (raw.length > 6000) return { text: "", error: "Yalnızca talep metnini yapıştırın." };
  let text = raw;
  if (raw.startsWith("{") || raw.startsWith("[")) {
    try { text = readPreview(raw); } catch { text = ""; }
    if (!text) return { text: "", error: "Taslak okunamadı. Yalnızca talep metnini yapıştırın." };
  }
  if (text.length < 5) return { text: "", error: "İhtiyacınızı biraz daha ayrıntılı yazın." };
  if (text.length > 1500) return { text: "", error: "Talebi 1.500 karaktere kısaltın." };
  if (describeContactInfo(text).length || /@|https?:|www\./i.test(text)) {
    return { text: "", error: "Aktarmadan önce iletişim bilgilerini ve bağlantıları çıkarın." };
  }
  return { text, error: "" };
}

// Files must follow the Connect schema. Free text is accepted only by paste.
export async function readConnectFile(file: Blob) {
  const invalid = { text: "", error: "Talepo taslak dosyasını seçin veya talep metnini yapıştırın." };
  if (file.size > 24000) return invalid;
  try {
    const raw = (await file.text()).trim();
    if (!raw.startsWith("{")) return invalid;
    return reviewDraft(raw);
  } catch {
    return invalid;
  }
}
