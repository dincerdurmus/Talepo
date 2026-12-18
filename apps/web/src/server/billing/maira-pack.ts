import "server-only";
import { prisma } from "@/lib/prisma";
import { MAIRA_PACKS } from "@/lib/maira/credits";
import { isBillingMockAllowed, resolveConfiguredProviderId } from "@/lib/billing/provider";

export function allowMairaSimulation() {
  return isBillingMockAllowed() && resolveConfiguredProviderId() === "mock" &&
    [process.env.DIRECT_URL, process.env.DATABASE_URL].filter(Boolean).every(url =>
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url!).hostname));
}

// Local mock only. No offer quota, team balance or subscription is touched.
export async function simulateMairaPurchase(userId: string, packId: string, attempt: string) {
  if (!allowMairaSimulation()) throw Error("disabled");
  const pack = MAIRA_PACKS.find(p => p.id === packId);
  if (!pack || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(attempt)) throw Error("invalid");
  const providerEventId = "maira:mock:" + userId + ":" + attempt;
  await prisma.creditLedgerEntry.createMany({
    data: [{ subjectType: "USER", subjectId: userId, entryType: "PURCHASE", packId,
      credits: pack.credits, providerEventId, note: "TEST " + pack.priceUsd + " USD" }],
    skipDuplicates: true,
  });
  const saved = await prisma.creditLedgerEntry.findUniqueOrThrow({ where: { providerEventId } });
  if (saved.packId !== packId || saved.subjectId !== userId) throw Error("conflict");
}
