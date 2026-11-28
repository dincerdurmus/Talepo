import { createSubsystemLogger } from "@/lib/observability/logger";
import { payingWorkspaceWhere } from "@/lib/membership/paying-workspace";
import { prisma } from "@/lib/prisma";

/**
 * ÜYELİĞİ BİTEN FİRMAYA HATIRLATMA (2026-11-28).
 *
 * Üyeliği biten çalışma alanı artık dağıtımdan çıkar (bkz. paying-workspace).
 * Firma bunu sessizce yaşarsa "talep gelmiyor" sanır. Bu modül, firmanın
 * kategorisinde yeni bir talep yayınlandığında sahibine neden görmediğini
 * söyler. Talebin kendisini, başlığını ya da ayrıntısını VERMEZ: ücretli
 * hakkın karşılığı talebin kendisidir.
 *
 * Aynı kullanıcıya yedi günde en fazla bir kez yazılır. Asla fırlatmaz ve
 * dağıtımı bekletmez; çağıran `void` ile çağırır.
 */

const log = createSubsystemLogger("request.dormant-workspace");

export const DORMANT_WORKSPACE_TITLE = "Üyeliğiniz bittiği için yeni talepleri göremiyorsunuz";
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const SCAN_CAP = 500;

export async function nudgeDormantWorkspaces(input: {
  categoryId: string;
  categoryName: string;
  excludeUserId: string;
}): Promise<{ notified: number }> {
  try {
    const now = new Date();
    const dormant = await prisma.company.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        categories: { some: { categoryId: input.categoryId } },
        NOT: payingWorkspaceWhere(now),
      },
      select: {
        id: true,
        members: {
          where: { role: "OWNER", status: "ACTIVE" },
          select: { userId: true },
          take: 1,
        },
      },
      take: SCAN_CAP,
    });
    const ownerByUser = new Map<string, string>();
    for (const company of dormant) {
      const ownerId = company.members[0]?.userId;
      if (ownerId && ownerId !== input.excludeUserId && !ownerByUser.has(ownerId)) {
        ownerByUser.set(ownerId, company.id);
      }
    }
    if (ownerByUser.size === 0) return { notified: 0 };

    const recent = await prisma.notification.findMany({
      where: {
        userId: { in: [...ownerByUser.keys()] },
        type: "GENERAL",
        title: DORMANT_WORKSPACE_TITLE,
        createdAt: { gt: new Date(now.getTime() - WINDOW_MS) },
      },
      select: { userId: true },
    });
    const alreadyTold = new Set(recent.map((row) => row.userId));
    const data = [...ownerByUser.entries()]
      .filter(([userId]) => !alreadyTold.has(userId))
      .map(([userId, companyId]) => ({
        userId,
        companyId,
        type: "GENERAL" as const,
        title: DORMANT_WORKSPACE_TITLE,
        message: `${input.categoryName} alanında yeni talepler yayınlanıyor, ancak Profesyonel üyeliğiniz sona erdiği için firmanızın talep listesine düşmüyor. Üyeliğinizi yenilediğinizde açık talepler listenize eklenir.`,
        actionUrl: "/panel/plan",
      }));
    if (data.length === 0) return { notified: 0 };
    await prisma.notification.createMany({ data });
    return { notified: data.length };
  } catch (error) {
    log.warn("request.dormant_workspace.nudge_failed", {
      outcome: "failure",
      context: { errorName: error instanceof Error ? error.name : "unknown" },
    });
    return { notified: 0 };
  }
}
