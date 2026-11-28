import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit } from "@/lib/observability/rate-limit";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { MessageValidationError } from "@/server/message/errors";
import { openPreAcceptConversation } from "@/server/message/pre-accept-questions";

/** Bekleyen teklif için kabulden önce soru-cevap konuşmasını açar. */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    assertRateLimit({
      key: `offer.conversation.open:user:${user.id}`,
      limit: 20,
      windowMs: 60_000,
    });
    const { conversationId } = await openPreAcceptConversation(user.id, id);
    return NextResponse.json({
      ok: true,
      conversationId,
      redirectTo: `/panel/mesajlar/${conversationId}`,
    });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    if (error instanceof MessageValidationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 400 });
    }
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return NextResponse.json({ ok: false, message: error.userMessage }, { status: 429 });
    }
    console.error("[offers/conversation]", error);
    return NextResponse.json({ ok: false, message: "Soru-cevap açılamadı." }, { status: 500 });
  }
}
