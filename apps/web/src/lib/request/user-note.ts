/**
 * KİŞİNİN KENDİ NOTU (kurucu, 2026-12-04).
 *
 * "İnsanlara bilgilerini doldurtup talep kartına ekliyoruz, ama insanlar başka
 * bir açıklama da eklemek isteyebilirler. Onlara o imkânı da vermek lazım."
 * Kartın satırları sorulardan gelir; soruların sormadığı şey ("zemin kat
 * olmasın", "fatura şart", sokak adı) için yer yoktu. Kartın altındaki not
 * alanı bunun içindir.
 *
 * Not ayrı bir alan DEĞİLDİR: yayında açıklamanın sonuna, kendi başlığıyla
 * eklenir. Böylece tedarikçinin gördüğü açıklamada durur ve açıklama için
 * geçerli her kural ona da uygulanır; iletişim bilgisi sunucuda açıklamadan
 * çıkarılır (`contact-notice.ts`), nottan da çıkar. Kişinin yazdığı cümle
 * (`rawInput`) nota karışmaz.
 */

/** Liste satırına ve tedarikçinin okuma sabrına göre varsayılan sınır; kurucudan gelmedi. */
export const USER_NOTE_MAX_LENGTH = 600;
export const USER_NOTE_HEADING = "Alıcının notu:";

/** Baştaki ve sondaki boşluk gider, üst üste boş satırlar teke iner, sınır uygulanır. */
export function normalizeUserNote(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t]+\n/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim()
    .slice(0, USER_NOTE_MAX_LENGTH)
    .trim();
}

/** Not boşsa açıklama aynen döner; doluysa kendi başlığıyla sona eklenir. */
export function appendUserNote(description: string, note: string | null | undefined): string {
  const clean = normalizeUserNote(note);
  if (!clean) return description;
  const body = description.trimEnd();
  return body ? `${body}\n\n${USER_NOTE_HEADING}\n${clean}` : `${USER_NOTE_HEADING}\n${clean}`;
}

/** Read the section written by appendUserNote without inserting it into rawInput. */
export function splitUserNote(description: string | null | undefined) {
  const text = (description ?? "").replace(/\r\n?/gu, "\n");
  const marker = USER_NOTE_HEADING + "\n";
  const index = text.startsWith(marker) ? 0 : text.indexOf("\n\n" + marker);
  if (index < 0) return { body: text, note: "" };
  const start = index + (index === 0 && text.startsWith(marker) ? 0 : 2);
  return { body: text.slice(0, index), note: normalizeUserNote(text.slice(start + marker.length)) };
}
