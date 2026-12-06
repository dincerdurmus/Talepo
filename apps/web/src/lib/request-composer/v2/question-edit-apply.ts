/**
 * SORU EDİTÖRÜNÜN SAYFADAKİ ETKİSİ (kurucu, 2026-12-06: "editörü siteye
 * bağla").
 *
 * Kurucunun örneği: "2027 Honda arıyorum" yazınca durum sorusunda
 * "Yenilenmiş" çıkıyordu; araba için böyle bir seçenek yoktur. Gizli ölçümde
 * (300 cümle, canlı) editör 49 cümlede seçenek attı, 43 cümlede soru atladı.
 *
 * Sayfaya yalnız iki etki bağlanır:
 *   atlama: bu talep için anlamsız isteğe bağlı soru sorulmaz,
 *   seçenek atma: ürün türü için hiç geçerli olmayan seçenek gösterilmez.
 * Ön doldurma ve yeni soru ekleme bağlanmaz: kişinin onaylamadığı bir cevap
 * yazılmaz, yeni sorular ise kurucu görmeden kurala dönmez. Sunucu onları
 * öğrenme kaydına yazar.
 *
 * Koruma: kişinin ekranda gördüğü ya da cevapladığı soru atlanmaz; yayını
 * kilitleyen soru hiç atlanmaz
 * (sunucu süzgeci ve zamanlayıcı ayrı ayrı korur). Editör gecikir ya da yanılırsa
 * kural motorunun soruları olduğu gibi kalır.
 */

export type ClientQuestionEdit = {
  skipped: string[];
  dropped: Record<string, string[]>;
};

/** Sunucu cevabını okur; beklenmeyen her biçim null döner. */
export function readQuestionEdit(raw: unknown): ClientQuestionEdit | null {
  if (!raw || typeof raw !== "object") return null;
  const edit = raw as { skipped?: unknown; dropped?: unknown };
  const skipped = Array.isArray(edit.skipped)
    ? edit.skipped.flatMap((item) => {
        const key = (item as { key?: unknown })?.key;
        return typeof key === "string" && key ? [key] : [];
      })
    : [];
  const dropped: Record<string, string[]> = {};
  if (Array.isArray(edit.dropped)) {
    for (const item of edit.dropped) {
      const key = (item as { key?: unknown })?.key;
      const values = (item as { values?: unknown })?.values;
      if (typeof key !== "string" || !key || !Array.isArray(values)) continue;
      const list = values.filter((v): v is string => typeof v === "string" && v.length > 0);
      if (list.length) dropped[key] = list;
    }
  }
  if (!skipped.length && !Object.keys(dropped).length) return null;
  return { skipped: [...new Set(skipped)], dropped };
}

/**
 * Zamanlayıcıya giden atlama listesi. Kişinin gördüğü, cevapladığı ya da
 * açık tuttuğu soru listeden çıkarılır: ekrandaki soru elinden alınmaz.
 * Yayını kilitleyen soruyu zamanlayıcı zaten kapatmaz (isFieldSatisfied).
 */
export function editorSkippedKeysFor(edit: ClientQuestionEdit | null, seen: Iterable<string>): string[] {
  if (!edit?.skipped.length) return [];
  const protect = new Set(seen);
  return edit.skipped.filter((key) => !protect.has(key));
}

type OptionLike = { value: string; soft?: boolean; opensCustom?: boolean };

/**
 * Atılan seçenekler gösterilmez. Açık duran soru da budanır: canlıda
 * ölçüldü (2026-12-06, "2027 Honda arıyorum") sıradaki soru cevap gelir
 * gelmez açık soru olduğundan, açık soruyu koruyan ilk sürümde "Yenilenmiş"
 * hiç atılmıyordu. Seçilmiş seçenek cevaptır ve soru zaten kapanır.
 */
export function applyEditToQuestionOptions<Q extends { fieldKey: string; control?: { options?: OptionLike[] } }>(
  questions: Q[],
  edit: ClientQuestionEdit | null,
): Q[] {
  if (!edit || !Object.keys(edit.dropped).length) return questions;
  return questions.map((question) => {
    const drop = edit.dropped[question.fieldKey];
    const options = question.control?.options;
    if (!drop?.length || !options?.length) return question;
    const dropSet = new Set(drop);
    const kept = options.filter((option) => option.soft || option.opensCustom || !dropSet.has(option.value));
    /* Gerçek seçenek kalmazsa düzenleme yok sayılır. */
    if (!kept.some((option) => !option.soft && !option.opensCustom)) return question;
    if (kept.length === options.length) return question;
    return { ...question, control: { ...question.control, options: kept } };
  });
}
