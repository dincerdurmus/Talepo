/**
 * TALEPTE İLETİŞİM BİLGİSİ — GİZLENİR VE KİŞİYE SÖYLENİR (kurucu, 2026-12-02).
 *
 * Önceki karar (D-0031, 2026-09-23) kişiye iki seçenek sunuyordu: "Kaldır" ve
 * "Kalsın". Kurucu 2026-12-02 soru turunda bunu değiştirdi: iletişim bilgisi
 * her zaman gizlenir, kişiye yalnız söylenir. "Kalsın" seçeneği yoktur.
 *
 * TALEP ENGELLENMEZ. Numarasını yazan kişinin talebi reddedilmez; numara
 * başlıktan, açıklamadan ve saklanan cümleden çıkarılır, geri kalanı yayına
 * girer. Uygulama sunucudadır: istemci ne gönderirse göndersin sonuç aynıdır.
 *
 * NE LOGLANIR. Yalnız bulunan bilginin TÜRÜ (telefon / e-posta / IBAN / sosyal
 * hesap). İletişim bilgisinin KENDİSİ hiçbir olaya, loga ya da rapora girmez.
 */
import type { ContactInfoKind } from "@/lib/membership/contact-filter";

/** Tek sonuç vardır; tür eski istemcilerin gönderdiği alanla uyum için durur. */
export type ContactChoice = "REMOVED";

export const CONTACT_IN_REQUEST_NOTICE =
  "Talebinize iletişim bilgisi yazdınız. Talepo bunu gizler: başlıkta ve " +
  "açıklamada görünmez. Teklif veren firmalar size Talepo üzerinden ulaşır.";

export const CONTACT_REMOVE_ACTION_LABEL = "Tamam";

/**
 * İstemciden gelen seçimi oku. Ne gelirse gelsin sonuç "kaldır"dır: eski bir
 * istemci hâlâ "KEPT" gönderebilir ve o değer artık hiçbir şeyi açmaz.
 */
export function parseContactChoice(_raw: unknown): ContactChoice {
  return "REMOVED";
}

/** Analitik olayına giden yük — iletişim bilgisinin kendisi asla yok. */
export function contactChoiceTelemetry(input: {
  choice: ContactChoice;
  kinds: readonly ContactInfoKind[];
}): { choice: ContactChoice; kinds: string } {
  return { choice: input.choice, kinds: [...input.kinds].sort().join(",") };
}

/**
 * ELLE YAZILAN BAŞLIK (kurucu, 2026-12-02): başlık kalır; ürünü ya da hizmeti
 * adlandırmıyorsa kişiye bir kez söylenir. Metinler burada durur ki ekran ve
 * doğrulayıcı aynı cümleyi okusun.
 */
export const MANUAL_TITLE_NOTICE =
  "Yazdığınız başlık ne aradığınızı adlandırmıyor. Firmalar önce başlığı okur; " +
  "ürünün ya da hizmetin adı başlıkta geçerse talebiniz doğru firmaların karşısına çıkar.";

export const MANUAL_TITLE_USE_SUGGESTED_LABEL = "Önerilen başlığı kullan";
export const MANUAL_TITLE_KEEP_LABEL = "Böyle kalsın";

/**
 * İSTEĞE BAĞLI SORULARIN NOTU (kurucu, 2026-12-02): "Hepsi geçilebilir olsun
 * ama bunları da doldurmanızı öneririz." Her kategoride aynı cümle.
 *
 * 2026-12-03 (kurucu): "soruları doldurmadan talebin yayınlanabileceği bilgisi
 * çok zor görünüyor"; "ilk giren kişi hâlâ doldurmak zorundaymış gibi
 * düşünebilir, yardımcı olmamız lazım." Not artık önce talebin hazır olduğunu
 * ve hemen yayınlanabileceğini, sonra soruların zorunlu olmadığını söyler.
 */
export const OPTIONAL_DETAILS_NOTE =
  "Talebiniz yayına hazır, isterseniz hemen yayınlayabilirsiniz. Daha iyi teklif almanız için birkaç kısa sorum var. Cevaplamak zorunda değilsiniz.";

/** Yayın düğmesinin altındaki satır; yalnız isteğe bağlı soru varken görünür. */
export const PUBLISH_WITHOUT_ANSWERS_NOTE = "Sorular zorunlu değil. İstediğiniz an yayınlayabilirsiniz.";
