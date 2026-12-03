-- Yapay zekadan ogrenilen urun adlari (kurucu, 2026-12-03).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- PENDING aday hicbir seyi degistirmez; admin onaylayinca (ACTIVE) kural motoru okur.
CREATE TABLE "LearnedRoute" (
    "id" UUID NOT NULL,
    "phrase" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "confirmations" INTEGER NOT NULL DEFAULT 0,
    "examples" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT NOT NULL DEFAULT 'publish',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),
    "decidedBy" TEXT,
    CONSTRAINT "LearnedRoute_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LearnedRoute_phrase_categoryId_key" ON "LearnedRoute"("phrase", "categoryId");
CREATE INDEX "LearnedRoute_status_idx" ON "LearnedRoute"("status");

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "LearnedRoute" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "LearnedRoute" FROM PUBLIC;
REVOKE ALL ON TABLE "LearnedRoute" FROM anon, authenticated;
