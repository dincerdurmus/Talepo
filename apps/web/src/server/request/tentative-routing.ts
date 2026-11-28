import { createSubsystemLogger } from "@/lib/observability/logger";
import { prisma } from "@/lib/prisma";
import { syncFromText } from "@/lib/request-composer/sync";
import { talepoRootIds } from "@/lib/request-decisions/category-membership-proof";

/**
 * OLASI KATEGORİ — emin olunmayan talep bekletilmez, emin gibi de sunulmaz
 * (2026-11-28).
 *
 * Ölçülen kusur (popülasyon simülasyonu, 300 hesap, 192 talep): kategorisi
 * onaylanmamış talepler inceleme kuyruğuna düşüyor ve bir yönetici tek tek
 * onaylayana kadar hiç yayınlanmıyordu; taleplerin yüzde 11'i böyle bekledi.
 * Bekleyen 18 kök talebin 18'inde motorun önerdiği kök doğruydu. Yani insan,
 * çoğu zaman zaten doğru olan bir öneriyi onaylamak için sıraya giriyordu.
 *
 * Kurucu kararı değişmedi: emin değilse emin gibi davranmasın (2026-11-27).
 * Değişen, emin olmamanın nasıl ifade edildiği:
 *   - Talep KATEGORİ İDDİA ETMEDEN yayınlanır (sistem kategorisi).
 *   - Motorun kesinleşmemiş önerisi varsa talep o kökün firmalarına "olası"
 *     etiketiyle gösterilir. Bildirim metni bunu açıkça söyler.
 *   - Alıcıya kategorinin kesinleşmediği ve nasıl kesinleştireceği söylenir.
 *
 * Öneri burada talebin KENDİ METNİNDEN yeniden türetilir; istemciden gelen
 * hiçbir alan öneri sayılmaz. İstemciden okunan tek şey kullanıcının "hiçbiri"
 * demiş olmasıdır: reddedilen öneriyle dağıtım yapılmaz.
 */

const log = createSubsystemLogger("request.tentative-routing");

/** Olası eşleşmenin puanı: kategori eşleşmesinin (80/100) altında, şehir kurtarmasının (50) üstünde. */
export const TENTATIVE_MATCH_SCORE = 70;

const BUYER_TITLE = "Talebinizin kategorisi kesinleşmedi";

function userRejectedEveryCategory(rawProjection: unknown): boolean {
  if (!rawProjection || typeof rawProjection !== "object") return false;
  const understanding = (rawProjection as Record<string, unknown>).understanding;
  if (!understanding || typeof understanding !== "object") return false;
  const resolution = (understanding as Record<string, unknown>).categoryResolution;
  if (!resolution || typeof resolution !== "object") return false;
  return (resolution as Record<string, unknown>).userChoice === "none_of_these";
}

/**
 * Sistem kategorisindeki bir talep için motorun kök önerisi. Öneri yoksa,
 * kök değilse ya da kullanıcı öneriyi reddettiyse `null`.
 *
 * Sıra, yayın ekranının kullandığı sırayla aynıdır: emin karar, ipucu yolu,
 * geçici karar. Emin karar buraya ancak talep kategori iddia etmeden
 * yayınlandıysa ulaşır; o durumda da "olası" olarak ele alınır.
 */
export function resolveTentativeRoot(input: {
  text: string | null | undefined;
  discoveryProjection: unknown;
}): string | null {
  const text = input.text?.trim() ?? "";
  if (text.length < 3) return null;
  if (userRejectedEveryCategory(input.discoveryProjection)) return null;
  const roots = new Set(talepoRootIds());
  const state = syncFromText(null, text).state;
  const decision = state.understanding.category;
  const ordered = [
    decision.status === "CONFIDENT" ? decision.value : null,
    state.categoryId,
    decision.status === "TENTATIVE" ? decision.value : null,
  ];
  for (const candidate of ordered) {
    if (typeof candidate === "string" && roots.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Alıcıya durumu söyler. Aynı talep için ikinci kez yazılmaz. Asla fırlatmaz:
 * bir bildirim yazılamadı diye yayın ya da dağıtım düşmez.
 */
export async function notifyBuyerTentativeRouting(input: {
  requestId: string;
  buyerUserId: string;
  requestTitle: string;
  categoryName: string;
  reachedCompanyCount: number;
}): Promise<void> {
  try {
    const existing = await prisma.notification.findFirst({
      where: {
        requestId: input.requestId,
        userId: input.buyerUserId,
        type: "GENERAL",
        title: BUYER_TITLE,
      },
      select: { id: true },
    });
    if (existing) return;
    await prisma.notification.create({
      data: {
        userId: input.buyerUserId,
        type: "GENERAL",
        title: BUYER_TITLE,
        message: `“${input.requestTitle}” talebiniz yayında. Kategorisinden emin olamadığımız için bir kategori iddia etmedik; ${input.categoryName} alanındaki ${input.reachedCompanyCount} firmanın talep listesine “olası” olarak düştü. Kategoriyi kendiniz seçerseniz kesin eşleşme olarak gösterilir.`,
        actionUrl: `/panel/taleplerim/${input.requestId}/duzenle`,
        requestId: input.requestId,
      },
    });
  } catch (error) {
    log.warn("request.tentative_routing.buyer_notice_failed", {
      outcome: "failure",
      requestId: input.requestId,
      context: { errorName: error instanceof Error ? error.name : "unknown" },
    });
  }
}
