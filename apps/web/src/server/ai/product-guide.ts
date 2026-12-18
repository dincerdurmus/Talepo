import "server-only";

import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import {
  parseProductGuide,
  PRODUCT_GUIDE_VERSION,
  productGuideKey,
  serializeProductGuide,
  type ProductGuide,
} from "@/lib/request-composer/v2/product-guide";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

import { writeProductGuideWith } from "./product-guide-core";

/** Aynı ürünün rehberi aynı anda iki kez yazılmasın (aynı süreç içinde). */
const inFlight = new Map<string, Promise<ProductGuide>>();
/** Süreç içi önbellek: saklanan rehber her istekte veritabanından okunmasın. */
const memory = new Map<string, ProductGuide>();
const MEMORY_LIMIT = 2_000;

/**
 * GÜNLÜK YAZIM TAVANI. Maliyeti sınırlayan budur: bir rehber yazımı yaklaşık
 * 0,0002 dolardır, tavan günde en çok 1 dolar eder. Saklanan rehberi okumak
 * tavana sayılmaz. Tavan dolunca yeni ürün rehbersiz kalır ve sayfa küratörlü
 * listeyle devam eder. Süreç içidir; yeniden başlatmada sıfırlanır.
 */
export const PRODUCT_GUIDE_DAILY_WRITE_CAP = 5_000;
let writeDay = "";
let writesToday = 0;

function spendWrite(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== writeDay) {
    writeDay = today;
    writesToday = 0;
  }
  if (writesToday >= PRODUCT_GUIDE_DAILY_WRITE_CAP) throw new Error("guide_budget");
  writesToday += 1;
}

/**
 * ÜRÜN BAŞINA BİR KEZ (kurucu, 2026-12-03). Saklanan rehber varsa o döner ve
 * yapay zekâya gidilmez; yoksa yazılır ve saklanır. Kural sürümü değişince
 * (PRODUCT_GUIDE_VERSION) yeniden yazılır. Tablo `ProductGuide` ham SQL ile
 * okunur: istemci tipleri derlemede üretilir, bu dosya onlara bağlı kalmasın.
 */
export async function ensureProductGuide(input: { categoryId: string; categoryName: string; product: string }): Promise<ProductGuide> {
  const productKey = productGuideKey(input.product);
  const key = `${input.categoryId}|${productKey}|${PRODUCT_GUIDE_VERSION}`;
  const remembered = memory.get(key);
  if (remembered) return remembered;

  const rows = await prisma.$queryRaw<Array<{ guide: string }>>`
    SELECT "guide"::text AS "guide" FROM "ProductGuide"
    WHERE "categoryId" = ${input.categoryId} AND "productKey" = ${productKey} AND "version" = ${PRODUCT_GUIDE_VERSION}
    LIMIT 1`;
  const stored = parseProductGuide(rows[0]?.guide);
  if (stored) {
    remember(key, stored);
    return stored;
  }

  const running = inFlight.get(key);
  if (running) return running;
  const job = (async () => {
    spendWrite();
    const guide = await writeProductGuideWith(await resolveEngineConfig(), { categoryName: input.categoryName, product: input.product });
    await prisma.$executeRaw`
      INSERT INTO "ProductGuide" ("id", "categoryId", "productKey", "version", "guide", "createdAt")
      VALUES (${randomUUID()}::uuid, ${input.categoryId}, ${productKey}, ${PRODUCT_GUIDE_VERSION}, ${serializeProductGuide(guide)}::jsonb, now())
      ON CONFLICT ("categoryId", "productKey", "version") DO NOTHING`;
    remember(key, guide);
    return guide;
  })();
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    inFlight.delete(key);
  }
}

function remember(key: string, guide: ProductGuide): void {
  if (memory.size >= MEMORY_LIMIT) memory.delete(memory.keys().next().value as string);
  memory.set(key, guide);
}
