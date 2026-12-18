import { hasAppOrigin } from "@/server/auth/app-origin";
import { EntitlementError } from "@/lib/membership/types";
import { DomainError } from "@/lib/observability/errors";
import { assertRateLimitAsync, userKey } from "@/lib/observability/rate-limit";
import { prisma } from "@/lib/prisma";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";
import { draftIssue, writeNegotiationDraft } from "@/server/ai/negotiation-draft-core";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { getSendableConversation } from "@/server/message/conversation-access";
import { MessageValidationError } from "@/server/message/errors";
import { PRE_ACCEPT_MESSAGE_CAP_PER_SIDE } from "@/server/message/pre-accept-questions";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";

const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number, message: string) => Response.json({ ok: false, message }, { headers, status });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!hasAppOrigin(request) ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail(403, "İstek doğrulanamadı.");
  }
  if (Number(request.headers.get("content-length")) > 4096) return fail(413, "Taslak çok uzun.");

  try {
    const user = await requireUser();
    await assertUserCanAct(user.id);
    await assertRateLimitAsync({ key: userKey("negotiation-draft", user.id), limit: 10, windowMs: 60_000 });
    const { id } = await params;
    const access = await getSendableConversation(user.id, id);
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const issue = draftIssue(text, access.offerAccepted);
    if (issue) return fail(400, issue);

    if (!access.offerAccepted) {
      const sent = await prisma.message.count({
        where: { conversationId: id, senderUserId: user.id, type: "TEXT" },
      });
      if (sent >= PRE_ACCEPT_MESSAGE_CAP_PER_SIDE) return fail(403, "Kabul öncesi mesaj sınırına ulaştınız.");
    }

    const { value } = await withMairaCredits(user.id, "negotiation", async () =>
      writeNegotiationDraft(await resolveEngineConfig(), {
        text,
        categoryName: access.request.category?.name ?? null,
        isSupplier: access.isSupplier,
        offerAccepted: access.offerAccepted,
      }),
    );
    return Response.json({ ok: true, draft: value }, { headers });
  } catch (error) {
    if (error instanceof AuthenticationError) return fail(401, error.message);
    if (error instanceof EntitlementError) return fail(error.status, error.message);
    if (error instanceof DomainError) return fail(error.status, error.userMessage);
    if (error instanceof MessageValidationError) return fail(403, error.message);
    if (error instanceof MairaCreditError) return fail(429, error.message);
    return fail(503, "Maira şu anda taslağı düzenleyemedi. Mesajınızı kendiniz yazabilirsiniz.");
  }
}
