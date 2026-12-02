-- Akilli eslestirme: firma ve talep basina yapay zeka uyumu (kurucu, 2026-12-03).
-- Yalniz yeni bir tablo eklenir; mevcut tablolara ve verilere dokunulmaz.
-- Firma ya da talep silinirse uyum satiri da silinir.
CREATE TABLE "CompanyRequestFit" (
    "companyId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "profileHash" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "writtenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompanyRequestFit_pkey" PRIMARY KEY ("companyId","requestId")
);
CREATE INDEX "CompanyRequestFit_requestId_idx" ON "CompanyRequestFit"("requestId");

ALTER TABLE "CompanyRequestFit" ADD CONSTRAINT "CompanyRequestFit_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CompanyRequestFit" ADD CONSTRAINT "CompanyRequestFit_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "CompanyRequestFit" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "CompanyRequestFit" FROM PUBLIC;
REVOKE ALL ON TABLE "CompanyRequestFit" FROM anon, authenticated;
