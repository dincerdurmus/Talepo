import "server-only";

import { MAIRA_PACKS, type MairaAction } from "@/lib/maira/credits";
import { istanbulMonthStart } from "@/lib/membership/month";
import { OFFER_CREDIT_PACKS } from "@/lib/membership/plans";
import { prisma } from "@/lib/prisma";

const labels: Record<MairaAction, string> = {
  request: "Talep danışmanlığı",
  offer_draft: "Teklif taslağı",
  offer_compare: "Ayrıntılı teklif karşılaştırması",
  negotiation: "Pazarlık yanıtı",
  illustration: "Görsel üretimi",
  company_setup: "Firma profili",
};

type Usage = { uses: number; trials: number; monthly: number; extra: number };
type Pack = {
  id: string;
  kind: "maira" | "offer";
  credits: number;
  priceUsd: number;
  purchases: number;
  refunds: number;
  mockPurchases: number;
  mockRefunds: number;
};

export type MairaActivity = {
  actions: (Usage & { action: MairaAction; label: string })[];
  totals: Usage;
  packs: Pack[];
};

type Movement = { packId: string; simulation: boolean; purchases: number; refunds: number };

/** Month to date in Istanbul. Count settled wallet actions and ledger events,
 * independently of API attempts, subscription renewals and provider charges. */
export async function readMairaActivity(now = new Date()): Promise<MairaActivity> {
  const start = istanbulMonthStart(now);
  const empty = { purchases: 0, refunds: 0, mockPurchases: 0, mockRefunds: 0 };
  const packs: Pack[] = [
    ...MAIRA_PACKS.map(pack => ({ ...pack, kind: "maira" as const, ...empty })),
    ...Object.entries(OFFER_CREDIT_PACKS).map(([id, { credits, priceUsd }]) =>
      ({ id, kind: "offer" as const, credits, priceUsd, ...empty })),
  ];

  const [usage, movements] = await Promise.all([
    prisma.aiUsage.groupBy({
      by: ["feature"],
      where: { feature: { startsWith: "maira:used:" }, createdAt: { gte: start, lte: now } },
      _count: { _all: true },
    }),
    // Ledger timestamps are stored as UTC timestamp without time zone. Keep
    // event identifiers (which can include user ids) entirely in PostgreSQL.
    prisma.$queryRaw<Movement[]>`
      SELECT "packId",
             COALESCE("providerEventId" LIKE 'maira:mock:%'
                   OR "providerEventId" LIKE 'offer:mock:%'
                   OR starts_with("providerEventId", 'mock_evt_'), false) AS simulation,
             (COUNT(*) FILTER (WHERE "entryType" = 'PURCHASE'))::int AS purchases,
             (COUNT(*) FILTER (WHERE "entryType" = 'REFUND'))::int AS refunds
        FROM "CreditLedgerEntry"
       WHERE "createdAt" >= (${start}::timestamptz AT TIME ZONE 'UTC')
         AND "createdAt" <= (${now}::timestamptz AT TIME ZONE 'UTC')
         AND "packId" = ANY(${packs.map(pack => pack.id)}::text[])
         AND "entryType" IN ('PURCHASE', 'REFUND')
       GROUP BY "packId", simulation`,
  ]);

  for (const movement of movements) {
    const pack = packs.find(p => p.id === movement.packId);
    if (!pack) continue;
    pack[movement.simulation ? "mockPurchases" : "purchases"] += movement.purchases;
    pack[movement.simulation ? "mockRefunds" : "refunds"] += movement.refunds;
  }

  const totals = { uses: 0, trials: 0, monthly: 0, extra: 0 };
  const actions = (Object.keys(labels) as MairaAction[]).map(action =>
    ({ action, label: labels[action], ...totals }));
  for (const { feature, _count } of usage) {
    // Preserve the actual historical allocation. Never price older actions at today's rate.
    const match = /^maira:used:([a-z_]+):(\d{1,9}):(\d{1,9})$/.exec(feature);
    if (!match) continue;
    const action = actions.find(row => row.action === match[1]);
    if (!action) continue;
    const monthly = Number(match[2]);
    const extra = Number(match[3]);
    for (const row of [action, totals]) {
      row.uses += _count._all;
      if (!monthly && !extra) row.trials += _count._all;
      row.monthly += monthly * _count._all;
      row.extra += extra * _count._all;
    }
  }

  return { actions, totals, packs };
}
