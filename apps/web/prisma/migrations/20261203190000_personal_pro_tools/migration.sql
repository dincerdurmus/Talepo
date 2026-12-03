-- Firmasi olmayan Pro hesap icin hizmet kategorileri ve akilli eslestirme uyumlari
-- (kurucu, 2026-12-03). Yalniz iki yeni tablo eklenir; mevcut tablolara ve verilere
-- dokunulmaz. Kisi, kategori ya da talep silinirse ilgili satir da silinir.
CREATE TABLE "UserServiceCategory" (
    "userId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserServiceCategory_pkey" PRIMARY KEY ("userId","categoryId")
);
CREATE INDEX "UserServiceCategory_categoryId_idx" ON "UserServiceCategory"("categoryId");
ALTER TABLE "UserServiceCategory" ADD CONSTRAINT "UserServiceCategory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserServiceCategory" ADD CONSTRAINT "UserServiceCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "UserRequestFit" (
    "userId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "profileHash" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "writtenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserRequestFit_pkey" PRIMARY KEY ("userId","requestId")
);
CREATE INDEX "UserRequestFit_requestId_idx" ON "UserRequestFit"("requestId");
ALTER TABLE "UserRequestFit" ADD CONSTRAINT "UserRequestFit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserRequestFit" ADD CONSTRAINT "UserRequestFit_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Uygulama oturumlarini NextAuth tasir; tarayicidan Supabase Data API erisimi yoktur.
ALTER TABLE "UserServiceCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UserRequestFit" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "UserServiceCategory" FROM PUBLIC;
REVOKE ALL ON TABLE "UserRequestFit" FROM PUBLIC;
REVOKE ALL ON TABLE "UserServiceCategory" FROM anon, authenticated;
REVOKE ALL ON TABLE "UserRequestFit" FROM anon, authenticated;
