-- Yapay zekanin urun basina bir kez yazdigi urun rehberi (kurucu, 2026-12-03).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Rehber kisinin cumlesini, butcesini ve iletisim bilgisini tasimaz; yalniz urun adi ve kategori.
CREATE TABLE "ProductGuide" (
    "id" UUID NOT NULL,
    "categoryId" TEXT NOT NULL,
    "productKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "guide" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductGuide_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductGuide_categoryId_productKey_version_key" ON "ProductGuide"("categoryId", "productKey", "version");

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "ProductGuide" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ProductGuide" FROM PUBLIC;
REVOKE ALL ON TABLE "ProductGuide" FROM anon, authenticated;
