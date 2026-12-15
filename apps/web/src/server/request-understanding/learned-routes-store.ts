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
  categoryLabel: string | null;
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
    SELECT "phrase", "categoryId" FROM "LearnedRoute" WHERE "status" = 'ACTIVE'
      AND EXISTS (SELECT 1 FROM "Category" c WHERE c."slug" = "LearnedRoute"."categoryId" AND c."isActive")
    ORDER BY length("phrase") DESC, "phrase", "categoryId" LIMIT 2000`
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
    SELECT "id"::text, "phrase", "categoryId", "status", "confirmations", "examples", "source", "createdAt", "updatedAt", "decidedAt",
      (SELECT c."name" FROM "Category" c WHERE c."slug" = "LearnedRoute"."categoryId") AS "categoryLabel"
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
export async function decideLearnedRoute(id: string, action: "approve" | "reject" | "undo", adminId: string) {
  const status = action === "approve" ? "ACTIVE" : action === "reject" ? "REJECTED" : "PENDING";
  const result = await prisma.$transaction(async tx => {
    // Lock all alternatives in a stable order. Concurrent approvals for a
    // phrase must never create two independent active destinations.
    const choices = await tx.$queryRaw<Pick<LearnedRouteRow, "id" | "status" | "categoryId">[]>`
      SELECT "id"::text, "status", "categoryId" FROM "LearnedRoute"
      WHERE "phrase" = (SELECT "phrase" FROM "LearnedRoute" WHERE "id" = ${id}::uuid)
      ORDER BY "id" FOR UPDATE`;
    const candidate = choices.find(row => row.id === id.toLowerCase());
    if (!candidate) return "missing";
    if ((candidate.status === "PENDING") === (action === "undo")) return "stale";
    if (action === "approve") {
      if (choices.some(row => row.status === "ACTIVE")) return "conflict";
      const category = await tx.category.findUnique({ where: { slug: candidate.categoryId }, select: { isActive: true } });
      if (!category?.isActive || ["unknown", "unresolved"].includes(candidate.categoryId)) return "inactive";
    }
    await tx.$executeRaw`
      UPDATE "LearnedRoute"
      SET "status" = ${status}, "decidedAt" = ${action === "undo" ? null : new Date()}, "decidedBy" = ${action === "undo" ? null : adminId}, "updatedAt" = now()
      WHERE "id" = ${id}::uuid`;
    return "saved";
  });
  if (result === "saved") await loadLearnedRoutes(true);
  return result;
}
