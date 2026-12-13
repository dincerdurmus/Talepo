-- Talebe ornek gorsel ve talep fotosu (kurucu, 2026-12-13).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Bayt ozel depoda durur; bu tablo dizindir. Talep silinince gorsel satirlari da silinir.
CREATE TABLE IF NOT EXISTS "RequestMedia" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "byteLength" INTEGER NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "originalName" TEXT,
  "isCover" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RequestMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RequestMedia_requestId_sortOrder_idx"
  ON "RequestMedia"("requestId", "sortOrder");

ALTER TABLE "RequestMedia"
  DROP CONSTRAINT IF EXISTS "RequestMedia_requestId_fkey";

ALTER TABLE "RequestMedia"
  ADD CONSTRAINT "RequestMedia_requestId_fkey"
  FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "RequestMedia" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "RequestMedia" FROM PUBLIC;
REVOKE ALL ON TABLE "RequestMedia" FROM anon, authenticated;
