const assert = require("node:assert/strict");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

class AuthenticationError extends Error {}
class MairaCreditError extends Error {}
const preAccept = {
  PRE_ACCEPT_MESSAGE_CAP_PER_SIDE: 5,
  isPreAcceptOfferStatus: status => status === "SUBMITTED",
  supplierHasPreOfferQuestions: async () => true,
};
const userId = "buyer";
let signedIn = true, allowed = true, hasCredit = true, sent = 0, charges = 0, calls = 0;
const offer = {
  status: "SUBMITTED",
  submittedById: "seller",
  request: { createdById: userId, title: "Private title", category: { name: "Matbaa" } },
};
const conversation = { offer, status: "ACTIVE" };
const load = createLoader({
  "@/server/auth/require-user": {
    AuthenticationError,
    requireUser: async () => {
      if (!signedIn) throw new AuthenticationError("Sign in");
      return { id: userId };
    },
  },
  "@/server/auth/assert-user-can-act": { assertUserCanAct: async () => {} },
  "@/lib/observability/rate-limit": { assertRateLimitAsync: async () => {}, userKey: () => "test" },
  "@/server/company/company-write-access": {
    assertSelectedCompanyWriteAccess: async () => {},
    assertCompanyWriteAccess: async () => {},
  },
  "@/lib/panel/company-workspace": { getCompanyWorkspace: async () => null },
  "./pre-accept-questions": preAccept,
  "@/server/message/pre-accept-questions": preAccept,
  "@/lib/prisma": { prisma: {
    conversationParticipant: { findFirst: async ({ where }) =>
      allowed && where.conversationId === "id" && where.OR[0].userId === userId && where.leftAt === null
        ? { conversation } : null },
    message: { count: async () => sent },
  } },
  "@/server/request-understanding/engine/server": {
    resolveEngineConfig: () => ({ enabled: true, apiKey: "fake-test-only" }),
  },
  "@/server/ai/maira-credits": {
    MairaCreditError,
    async withMairaCredits(id, feature, run) {
      assert.equal(id, userId);
      assert.equal(feature, "negotiation");
      if (!hasCredit) throw new MairaCreditError("Kredi yok");
      const value = await run();
      charges++;
      return { value, remaining: 2 };
    },
  },
});

const { POST } = load("src/app/api/conversations/[id]/negotiation-draft/route.ts");
const source = "2 günde kargolanır mı?";
const request = async (text = source, origin = "https://example.test") => POST(
  new Request("https://example.test/api/conversations/id/negotiation-draft", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ text, userId: "seller", conversation: "secret history", offerAccepted: true }),
  }),
  { params: Promise.resolve({ id: "id" }) },
);
async function main() {
  process.env.APP_BASE_URL = "https://example.test";
  let draft = "2 gün içinde kargoya verebilir misiniz?";
  const original = global.fetch;
  global.fetch = async (_, init) => {
    calls++;
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.deepEqual(JSON.parse(body.messages[1].content), {
      rol: "alıcı", asama: offer.status === "ACCEPTED" ? "kabul sonrası" : "kabul öncesi",
      kategori: "Matbaa", taslak: source,
    });
    return Response.json({ choices: [{ message: { content: JSON.stringify({ draft }) } }] });
  };
  try {
    assert.equal((await request(source, "https://other.test")).status, 403);
    signedIn = false;
    assert.equal((await request()).status, 401);
    signedIn = true;
    allowed = false;
    assert.equal((await request()).status, 403);
    allowed = true;
    conversation.status = "CLOSED";
    assert.equal((await request()).status, 403);
    conversation.status = "ACTIVE";
    sent = 5;
    assert.equal((await request()).status, 403);
    sent = 0;
    for (const input of ["", "x".repeat(601), "0555 555 55 55", "test@example.org", "100 TL olur mu?"]) {
      assert.equal((await request(input)).status, 400);
    }
    hasCredit = false;
    assert.equal((await request()).status, 429);
    assert.equal(calls, 0);
    hasCredit = true;
    const valid = await request();
    assert.equal(valid.status, 200);
    assert.match(valid.headers.get("Cache-Control"), /no-store/);
    assert.deepEqual(await valid.json(), { ok: true, draft });
    offer.status = "ACCEPTED";
    sent = 10;
    assert.equal((await request()).status, 200);
    for (draft of ["", "3 gün içinde kargoya verebilir misiniz?", "2 gün için test@example.org"]) {
      assert.equal((await request()).status, 503);
    }
    assert.equal(calls, 5);
    assert.equal(charges, 2);
    console.log("PASS Maira drafts · permissions, pre-accept limits, privacy, credits, output checks");
  } finally {
    global.fetch = original;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
