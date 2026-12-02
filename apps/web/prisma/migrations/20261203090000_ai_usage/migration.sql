-- Pro yapay zeka araclarinin kullanim kaydi (kurucu, 2026-12-03).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Icerik (talep metni, taslak) tutulmaz: kim, hangi arac, ne zaman.
CREATE TABLE "AiUsage" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiUsage_userId_createdAt_idx" ON "AiUsage"("userId", "createdAt");

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "AiUsage" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "AiUsage" FROM PUBLIC;
REVOKE ALL ON TABLE "AiUsage" FROM anon, authenticated;
