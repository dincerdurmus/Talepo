-- Additive, backend-only draft storage. Existing marketplace records are untouched.
CREATE TABLE "RequestAssistantConversation" (
    "id" UUID NOT NULL,
    "owner" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RequestAssistantConversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RequestAssistantConversation_state_identity" CHECK (COALESCE((
      jsonb_typeof("state") = 'object' AND
      "state" ?& ARRAY['id', 'owner', 'revision'] AND
      jsonb_typeof("state"->'id') = 'string' AND
      jsonb_typeof("state"->'owner') = 'string' AND
      jsonb_typeof("state"->'revision') = 'number' AND
      "state"->>'id' = "id"::text AND
      "state"->>'owner' = "owner" AND
      ("state"->>'revision')::integer = "revision" AND "revision" >= 0
    ), false))
);
CREATE INDEX "RequestAssistantConversation_owner_updatedAt_id_idx"
    ON "RequestAssistantConversation"("owner", "updatedAt", "id");

-- NextAuth owns app sessions. There is intentionally no browser-facing
-- Supabase Auth policy and no anonymous/authenticated Data API access here.
ALTER TABLE "RequestAssistantConversation" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "RequestAssistantConversation" FROM PUBLIC;
REVOKE ALL ON TABLE "RequestAssistantConversation" FROM anon, authenticated;
