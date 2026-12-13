/**
 * "UZAKTAN" CEVABI TALEBE AİTTİR, KULLANICIYA DEĞİL (kurucu, 2026-12-13).
 *
 * Konum sorusuna "Uzaktan" cevabı yalnız uzaktan verilebilen işlerde anlam
 * taşır (web sitesi, çeviri, muhasebe, yazılım projesi). Sayfa şehir ve bütçe
 * cevabını talep metni değişince de saklar; bu rahatlık "Uzaktan" için yanlış
 * sonuç veriyordu. Canlıda ölçüldü (2026-12-13): "web sitesi yaptırmak
 * istiyorum" talebinde "Uzaktan" seçilip metin "araba arıyorum" yapıldığında
 * kart "Konum: Uzaktan" gösterdi ve talep konum sorulmadan yayına hazır
 * sayıldı. Aynı taşınma buzdolabı ve kiralık daire için 7 Aralık kodunda da
 * vardı; yeni bir hata değildir.
 *
 * Bu modül tek soruya cevap verir: bu talepte "Uzaktan" geçerli bir konum mu?
 * Kanonik durum (build-state) ve sayfa aynı fonksiyonu çağırır.
 *
 * Kural, "Uzaktan" seçeneğinin sunulduğu yerlerden daha DAR olamaz
 * (option-providers ve question-scheduler): sunulan bir seçeneği silmek,
 * kullanıcının cevabını elinden almak olur. Bu yüzden bağlam olarak hizmet
 * türü, ürün türü, konu adı ve ham metin birlikte okunur.
 */
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import { TECH_HARDWARE_SIGNAL, TECH_SOFTWARE_SIGNAL } from "@/lib/request-category-engine";
import type { RequestUnderstandingResult } from "@/lib/request-understanding/types";

import type { CanonicalFieldState } from "./types";
import { isRemoteEligibleService } from "./v2/question-profiles";

type RemoteLocationInput = {
  categoryId: string | null | undefined;
  understanding: Pick<RequestUnderstandingResult, "rawInput" | "requestSubject">;
  fields: Record<string, CanonicalFieldState | undefined>;
};

const fold = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("tr-TR");
const valueOf = (field: CanonicalFieldState | undefined) => (field?.kind === "VALUE" ? String(field.value ?? "") : "");

/** "Uzaktan" / "remote" cevabının kendisi mi? */
export function isRemoteLocationAnswer(value: unknown): boolean {
  const text = fold(value);
  return text === "uzaktan" || text === "remote" || text === "uzaktan uygun";
}

/** Bu talepte konum "Uzaktan" olabilir mi? */
export function remoteLocationAllowed(input: RemoteLocationInput): boolean {
  const raw = withoutRejectedRequestClauses(input.understanding.rawInput ?? "");
  const softwareProject =
    input.categoryId === "technology" &&
    (fold(valueOf(input.fields.needType)) === "software" ||
      (TECH_SOFTWARE_SIGNAL.test(raw) && !TECH_HARDWARE_SIGNAL.test(raw)));
  /* Yazılım ve web projesi her zaman uzaktan yapılabilir (kurucu, 2026-09-12). */
  if (softwareProject) return true;
  const serviceLike =
    input.categoryId === "services" ||
    input.categoryId === "health" ||
    input.understanding.requestSubject?.kind?.value === "SERVICE";
  if (!serviceLike) return false;
  const context = [
    valueOf(input.fields.serviceType),
    valueOf(input.fields.productType),
    String(input.understanding.requestSubject?.name?.value ?? ""),
    raw,
  ].join(" ");
  return isRemoteEligibleService(context);
}

/**
 * Önceki talepten taşınan "Uzaktan" cevabını, yeni talep uzaktan verilemiyorsa
 * düşürür. Yalnız şehir alanı tam olarak "Uzaktan" ise ve konum kipi "remote"
 * ise dokunur; gerçek bir il adı her zaman kalır.
 */
export function dropStaleRemoteLocation<T extends Record<string, CanonicalFieldState | undefined>>(
  fields: T,
  input: Omit<RemoteLocationInput, "fields">,
): T {
  const cityRemote = isRemoteLocationAnswer(valueOf(fields.city));
  const modeRemote = isRemoteLocationAnswer(valueOf(fields.locationMode));
  if (!cityRemote && !modeRemote) return fields;
  if (remoteLocationAllowed({ ...input, fields })) return fields;
  const next = { ...fields };
  if (cityRemote) delete next.city;
  if (modeRemote) delete next.locationMode;
  return next;
}
