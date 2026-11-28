import { createSubsystemLogger } from "@/lib/observability/logger";
import { isPaidPlan } from "@/lib/membership/plans";
import { prisma } from "@/lib/prisma";
import { backfillMatchesForCompany } from "@/server/request/distribute-request";

/**
 * PROFESYONEL ÜYELİK BAŞLADI YA DA YENİLENDİ (2026-11-28).
 *
 * Ölçülen iki kusur (popülasyon simülasyonu, 300 hesap):
 *   1. Profesyonel alıp firma açmayan 22 hesaba hiçbir talep düşmedi. Talepler
 *      firma kaydına dağıtılır; kategori ve şehir firma profilindedir. Hesap
 *      sahibine bunu söyleyen tek bir satır yoktu.
 *   2. Üyeliği biten firma dağıtımdan çıkar. Üyelik yenilendiğinde açık
 *      talepler firmaya kendiliğinden geri gelmiyordu.
 *
 * Bu modül plan yazıldıktan SONRA çağrılır ve iki durumu ayırır:
 *   - Firması yoksa: bir kez, firma profilini oluşturmasını söyler.
 *   - Firması varsa: sahibi olduğu firmalar için açık talepleri geriye dönük
 *     eşleştirir.
 *
 * Asla fırlatmaz; çağıran `void` ile çağırır. Plan yazımı bu yüzden düşmez.
 */

const log = createSubsystemLogger("membership.professional-activated");

export const COMPANY_SETUP_NUDGE_TITLE = "Talep almak için firma profilinizi oluşturun";

export async function onProfessionalActivated(input: {
  userId: string;
  planTier: string;
}): Promise<{ nudged: boolean; backfilledCompanies: number }> {
  if (!isPaidPlan(input.planTier)) return { nudged: false, backfilledCompanies: 0 };
  try {
    const owned = await prisma.companyMember.findMany({
      where: {
        userId: input.userId,
        role: "OWNER",
        status: "ACTIVE",
        company: { deletedAt: null },
      },
      select: { companyId: true },
    });

    if (owned.length === 0) {
      const existing = await prisma.notification.findFirst({
        where: { userId: input.userId, type: "GENERAL", title: COMPANY_SETUP_NUDGE_TITLE },
        select: { id: true },
      });
      if (existing) return { nudged: false, backfilledCompanies: 0 };
      await prisma.notification.create({
        data: {
          userId: input.userId,
          type: "GENERAL",
          title: COMPANY_SETUP_NUDGE_TITLE,
          message:
            "Profesyonel üyeliğiniz başladı. Talepler firma profilinizdeki kategorilere göre listenize düşer; firma profili oluşturmadan talep eşleşmesi, Takiplerim ve Fırsatlar açılmaz. Firma adınızı, şehrinizi ve çalıştığınız kategorileri girin.",
          actionUrl: "/panel/firma/yeni",
        },
      });
      return { nudged: true, backfilledCompanies: 0 };
    }

    let backfilledCompanies = 0;
    for (const row of owned) {
      try {
        await backfillMatchesForCompany(row.companyId);
        backfilledCompanies += 1;
      } catch (error) {
        log.warn("membership.professional_activated.backfill_failed", {
          outcome: "failure",
          context: { errorName: error instanceof Error ? error.name : "unknown" },
        });
      }
    }
    return { nudged: false, backfilledCompanies };
  } catch (error) {
    log.warn("membership.professional_activated.failed", {
      outcome: "failure",
      context: { errorName: error instanceof Error ? error.name : "unknown" },
    });
    return { nudged: false, backfilledCompanies: 0 };
  }
}

/**
 * Plan firma kaydına yazıldığında (firma bağlamında satın alma) aynı geri
 * getirme. Asla fırlatmaz.
 */
export async function onCompanyPlanActivated(input: {
  companyId: string;
  planTier: string;
}): Promise<{ backfilled: boolean }> {
  if (!isPaidPlan(input.planTier)) return { backfilled: false };
  try {
    await backfillMatchesForCompany(input.companyId);
    return { backfilled: true };
  } catch (error) {
    log.warn("membership.company_plan_activated.backfill_failed", {
      outcome: "failure",
      context: { errorName: error instanceof Error ? error.name : "unknown" },
    });
    return { backfilled: false };
  }
}
