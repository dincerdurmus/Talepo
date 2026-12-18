import "server-only";

import { prisma } from "@/lib/prisma";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

import {
  parseRequestBrief,
  requestBriefFactsHash,
  serializeRequestBrief,
  writeRequestBriefWith,
  type RequestBrief,
  type RequestBriefFacts,
} from "./request-brief-core";
import type { SupplierVisibleRequest } from "./request-facts";

/** Aynı talebin özeti aynı anda iki kez yazılmasın (aynı süreç içinde). */
const inFlight = new Map<string, Promise<RequestBrief>>();

export function requestBriefFactsOf(found: SupplierVisibleRequest): RequestBriefFacts {
  return {
    title: found.title,
    buyerSentence: found.buyerSentence,
    description: found.description,
    categoryName: found.categoryName,
    place: found.place,
    quantity: found.quantity,
    expectations: found.expectations,
    fields: found.fields,
  };
}

/**
 * TALEP BAŞINA BİR KEZ (kurucu, 2026-12-03). Saklanan özet talebin bugünkü
 * hâliyle eşleşiyorsa o döner ve yapay zekâya gidilmez. Eşleşmiyorsa (talep
 * düzenlendi ya da kural sürümü değişti) yeniden yazılır ve üstüne kaydedilir.
 * Firmanın aylık hakkından düşmez. Tablo `RequestBrief` ham SQL ile okunur:
 * istemci tipleri derlemede üretilir, bu dosya onlara bağlı kalmasın diye.
 */
export async function ensureRequestBrief(found: SupplierVisibleRequest): Promise<RequestBrief> {
  const facts = requestBriefFactsOf(found);
  const factsHash = requestBriefFactsHash(facts);
  const rows = await prisma.$queryRaw<Array<{ text: string; factsHash: string }>>`
    SELECT "text", "factsHash" FROM "RequestBrief" WHERE "requestId" = ${found.id} LIMIT 1`;
  const stored = rows[0];
  if (stored && stored.factsHash === factsHash) {
    const brief = parseRequestBrief(stored.text);
    if (brief) return brief;
  }

  const key = `${found.id}:${factsHash}`;
  const running = inFlight.get(key);
  if (running) return running;
  const job = (async () => {
    const brief = await writeRequestBriefWith(await resolveEngineConfig(), facts);
    await prisma.$executeRaw`
      INSERT INTO "RequestBrief" ("requestId", "text", "factsHash", "writtenAt")
      VALUES (${found.id}, ${serializeRequestBrief(brief)}, ${factsHash}, now())
      ON CONFLICT ("requestId") DO UPDATE
        SET "text" = EXCLUDED."text", "factsHash" = EXCLUDED."factsHash", "writtenAt" = EXCLUDED."writtenAt"`;
    return brief;
  })();
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    inFlight.delete(key);
  }
}
