import "server-only";

import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { setLearnedRoutes, type LearnedRoute } from "@/lib/request-understanding/learned-routes";

/**
 * ÖĞRENME LİSTESİ (kurucu, 2026-12-03). `LearnedRoute` tablosu ham SQL ile
 * okunur ve yazılır. Durumlar: PENDING (aday, hiçbir şeyi değiştirmez),
 * ACTIVE (admin onayladı, kural motoru okur), REJECTED (admin reddetti).
 * Kişinin cümlesinden yalnız ürün adı ve en çok üç örnek (iletişim bilgisi
 * çıkarılmış) tutulur.
 */
export type LearnedRouteRow = {
  id: string;
  phrase: string;
  categoryId: string;
  status: "PENDING" | "ACTIVE" | "REJECTED";
  confirmations: number;
  examples: string[];
  source: string;
  createdAt: Date;
  updatedAt: Date;
  decidedAt: Date | null;
};

const CACHE_MS = 5 * 60_000;
let loadedAt = 0;
let loading: Promise<LearnedRoute[]> | null = null;

/** Onaylı kalıpları kural motoruna yükler; beş dakika saklar. Hata olursa eski liste kalır. */
export async function loadLearnedRoutes(force = false): Promise<LearnedRoute[]> {
  if (!force && Date.now() - loadedAt < CACHE_MS && loading) return loading;
  loading = prisma.$queryRaw<LearnedRoute[]>`
    SELECT "phrase", "categoryId" FROM "LearnedRoute" WHERE "status" = 'ACTIVE' ORDER BY length("phrase") DESC LIMIT 2000`
    .then((routes) => {
      setLearnedRoutes(routes);
      loadedAt = Date.now();
      return routes;
    })
    .catch(() => {
      loadedAt = 0;
      return [];
    });
  return loading;
}

/** Yayından gelen aday: aynı ürün adı ve kök tekrar gelirse sayaç artar, örnek eklenir. */
export async function recordLearningCandidate(input: { phrase: string; categoryId: string; example: string }): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "LearnedRoute" ("id", "phrase", "categoryId", "status", "confirmations", "examples", "source", "createdAt", "updatedAt")
    VALUES (${randomUUID()}::uuid, ${input.phrase}, ${input.categoryId}, 'PENDING', 1, jsonb_build_array(${input.example}::text), 'publish', now(), now())
    ON CONFLICT ("phrase", "categoryId") DO UPDATE SET
      "confirmations" = "LearnedRoute"."confirmations" + 1,
      "examples" = CASE
        WHEN jsonb_array_length("LearnedRoute"."examples") >= 3 OR "LearnedRoute"."examples" ? ${input.example}
          THEN "LearnedRoute"."examples"
        ELSE "LearnedRoute"."examples" || jsonb_build_array(${input.example}::text)
      END,
      "updatedAt" = now()`;
}

export async function listLearnedRoutes(): Promise<LearnedRouteRow[]> {
  const rows = await prisma.$queryRaw<Array<Omit<LearnedRouteRow, "examples"> & { examples: unknown }>>`
    SELECT "id"::text, "phrase", "categoryId", "status", "confirmations", "examples", "source", "createdAt", "updatedAt", "decidedAt"
    FROM "LearnedRoute"
    ORDER BY CASE "status" WHEN 'PENDING' THEN 0 WHEN 'ACTIVE' THEN 1 ELSE 2 END, "confirmations" DESC, "updatedAt" DESC
    LIMIT 500`;
  return rows.map((row) => ({
    ...row,
    confirmations: Number(row.confirmations),
    examples: Array.isArray(row.examples) ? row.examples.filter((item): item is string => typeof item === "string") : [],
  }));
}

/** Admin kararı: onayla (ACTIVE), reddet (REJECTED) ya da geri al (PENDING). Liste hemen yenilenir. */
export async function decideLearnedRoute(id: string, action: "approve" | "reject" | "undo", adminId: string): Promise<boolean> {
  const status = action === "approve" ? "ACTIVE" : action === "reject" ? "REJECTED" : "PENDING";
  const changed = await prisma.$executeRaw`
    UPDATE "LearnedRoute"
    SET "status" = ${status}, "decidedAt" = ${action === "undo" ? null : new Date()}, "decidedBy" = ${action === "undo" ? null : adminId}, "updatedAt" = now()
    WHERE "id" = ${id}::uuid`;
  await loadLearnedRoutes(true);
  return changed > 0;
}
