-- Yapay zeka cagri kaydi (kurucu, 2026-12-03: maliyetleri admin panelinde gormek istiyor).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Kisi, cumle ya da cevap tutulmaz; arac, model, token sayilari, basari ve sure tutulur.
CREATE TABLE "AiCallLog" (
    "id" UUID NOT NULL,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "cachedTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "reasoningTokens" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiCallLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiCallLog_createdAt_idx" ON "AiCallLog"("createdAt");

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "AiCallLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AiCallLog" FROM PUBLIC;
REVOKE ALL ON TABLE "AiCallLog" FROM anon, authenticated;
