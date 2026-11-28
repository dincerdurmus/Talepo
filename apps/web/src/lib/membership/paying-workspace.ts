import type { Prisma } from "@/generated/prisma/client";

import { isPaidPlan, type PlanTierId } from "./plans";
import { resolveWorkspaceEffectivePlan } from "./workspace-effective-plan";

/**
 * ÜCRETİ ÖDENEN ÇALIŞMA ALANI — dağıtımın tek kapısı (2026-11-28).
 *
 * Ölçülen kusur (popülasyon simülasyonu, 300 hesap): Profesyonel üyeliği biten
 * firmalar talep almaya ve bildirim görmeye devam ediyordu. Firma çalışma
 * alanı Profesyonel üyelik gerektirir; üyelik bitince hak tablosu Standart'a
 * düşüyor ama dağıtım firmayı hâlâ tam üye gibi besliyordu.
 *
 * Bu modül iki şeyi BİRLİKTE taşır ve ikisi aynı kuralı söyler:
 *   - `isPayingWorkspace`: saf karar. Kaynağı `resolveWorkspaceEffectivePlan`.
 *   - `payingWorkspaceWhere`: aynı kararın veritabanı yüklemi. Dağıtım binlerce
 *     firmayı tek sorguda süzdüğü için karar satır satır değil, sorguda verilir.
 *
 * İkisinin ayrışmaması `verify-paying-workspace-v1` ile sınanır: yüklemin
 * yapısı saf kararın girdileriyle aynı dört alanı okur (firmanın kendi planı
 * ve bitişi, ACTIVE OWNER'ın planı ve bitişi), başka hiçbir alanı okumaz.
 */

const PAID_STORED_TIERS: PlanTierId[] = (
  ["STANDARD", "PREMIUM", "PROFESSIONAL", "CORPORATE"] as PlanTierId[]
).filter((tier) => isPaidPlan(tier));

export function isPayingWorkspace(input: {
  companyStoredPlanTier: PlanTierId;
  companyExpiresAt: Date | null | undefined;
  ownerStoredPlanTier?: PlanTierId | null;
  ownerExpiresAt?: Date | null;
  now?: Date;
}): boolean {
  return resolveWorkspaceEffectivePlan(input).effectivePlanTier === "PROFESSIONAL";
}

function notExpired(now: Date) {
  return [{ planExpiresAt: null }, { planExpiresAt: { gt: now } }];
}

export function payingWorkspaceWhere(now: Date = new Date()): Prisma.CompanyWhereInput {
  return {
    OR: [
      { planTier: { in: PAID_STORED_TIERS }, OR: notExpired(now) },
      {
        members: {
          some: {
            role: "OWNER",
            status: "ACTIVE",
            user: { planTier: { in: PAID_STORED_TIERS }, OR: notExpired(now) },
          },
        },
      },
    ],
  };
}

/** Yükleme giren depolanmış plan değerleri; doğrulayıcı bunu saf kararla karşılaştırır. */
export const PAYING_WORKSPACE_STORED_TIERS: readonly PlanTierId[] = PAID_STORED_TIERS;
