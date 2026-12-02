-- Pro firmalara gosterilen yapay zeka talep ozeti (kurucu, 2026-12-03).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Talep basina bir satir; talep silinirse ozet de silinir.
CREATE TABLE "RequestBrief" (
    "requestId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "factsHash" TEXT NOT NULL,
    "writtenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RequestBrief_pkey" PRIMARY KEY ("requestId")
);

ALTER TABLE "RequestBrief" ADD CONSTRAINT "RequestBrief_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "RequestBrief" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "RequestBrief" FROM PUBLIC;
REVOKE ALL ON TABLE "RequestBrief" FROM anon, authenticated;
