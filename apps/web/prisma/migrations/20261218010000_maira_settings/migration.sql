-- One installation-wide setting. Browser clients have no access, even through the Data API.
CREATE TABLE "MairaSettings" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "budgetCents" INTEGER CHECK ("budgetCents" BETWEEN 1 AND 1000000000),
  "encryptedKey" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "MairaSettings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "MairaSettings" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "MairaSettings" FROM anon;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "MairaSettings" FROM authenticated;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON TABLE "MairaSettings" FROM service_role;
  END IF;
END $$;
