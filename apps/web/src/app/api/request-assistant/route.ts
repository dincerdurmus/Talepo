import { MAIRA_COSTS } from "@/lib/maira/credits";
import { NextResponse } from "next/server";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { engineStatus, extractWithEngine, analyzeTopicsWithEngine, questionWithEngine, interpretReplyWithEngine } from "@/server/request-understanding/engine/server";
import { createConversationService } from "@/server/request-understanding/engine/conversation";
import { trustedQuestionContext } from "@/server/request-understanding/engine/question-context";
import { assertId, ConversationError } from "@/server/request-understanding/engine/conversation-store";
import { requestConversationRepository } from "@/server/request-understanding/engine/conversation-repository";
import { isLocalRequestPreview } from "@/server/request/local-preview";

export const runtime = "nodejs";
export const maxDuration = 300;
function conversationService(ownerId?: string, trialOnly = false) {
  const store = requestConversationRepository();
  return createConversationService(store, {
  meterStart: ownerId?.startsWith("user:") ? async work =>
    (await withMairaCredits(ownerId.slice(5), "request", work, result => result.status !== "error", trialOnly ? 0 : undefined)).value : undefined,
  extract: extractWithEngine, analyze: analyzeTopicsWithEngine, question: questionWithEngine, interpret: interpretReplyWithEngine,
  trustedContext: trustedQuestionContext,
  });
}
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
async function owner(request: Request) {
  const url = new URL(request.url);
  // Existing Talepo allows drafting before login. Local testing preserves that;
  // deployed access still requires the real account and account-action gate.
  const local = process.env.NODE_ENV !== "production" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (!local) {
    const { requireUser } = await import("@/server/auth/require-user");
    const { assertUserCanAct } = await import("@/server/auth/assert-user-can-act");
    const user = await requireUser(); await assertUserCanAct(user.id); return `user:${user.id}`;
  }
  const jar = await cookies(); let token = jar.get("talepo_request_session")?.value;
  if (!token || !/^[a-f0-9-]{36}$/i.test(token)) {
    token = randomUUID(); jar.set("talepo_request_session", token, { httpOnly: true, sameSite: "strict", secure: false, path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  return `local:${token}`;
}
function classifyFailureReason(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith("request_database_") || message === "persistent_request_database_required") return message;
  if (code === "42P01") return "db_table_missing";
  if (code === "28P01" || code === "28000" || code === "XX000") return "db_auth";
  if (code === "SELF_SIGNED_CERT_IN_CHAIN" || code === "DEPTH_ZERO_SELF_SIGNED_CERT" || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" || /ssl|tls|certificate/i.test(message)) return "db_tls";
  if (code === "ENOTFOUND" || code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "ENETUNREACH" || /timeout|connect/i.test(message)) return "db_connection";
  return "unexpected";
}
function failure(error: unknown) {
  if (error instanceof MairaCreditError) return reply({ ok: false, message: error.message }, 429);
  if (error instanceof Error && error.name === "AuthenticationError") return reply({ ok: false, message: "Devam etmek için giriş yapmalısın." }, 401);
  if (error instanceof ConversationError) return reply({ ok: false, message: error.code === "busy" ? "Talebin hâlâ değerlendiriliyor. Biraz bekleyip kaydı yenile." : "Kayıt güncellendi. Son durumu yükleyip tekrar dene." }, error.code === "not_found" ? 404 : 409);
  const reason = classifyFailureReason(error);
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  console.error("[request-assistant] 503 failure:", { reason, code, name: error instanceof Error ? error.name : typeof error });
  return reply({ ok: false, reason, message: "Hizmete şu anda ulaşılamıyor. Kaydını yenileyip tekrar deneyebilirsin." }, 503);
}
export async function GET(request: Request) {
  try {
    const status = await engineStatus();
    if (!status.enabled || !status.configured) return reply({ ok: true, enabled: false, conversation: null });
    const user = await owner(request); const id = new URL(request.url).searchParams.get("id");
    if (new URL(request.url).searchParams.get("status") === "1") {
      return reply({ ok: true, enabled: true, localPreview: isLocalRequestPreview(), conversation: null });
    }
    const { store, view } = conversationService();
    const conversation = id ? await store.read(id, user) : await store.latest(user);
    return reply({ ok: true, enabled: true, localPreview: isLocalRequestPreview(), conversation: conversation ? view(conversation) : null });
  } catch (e) { return failure(e); }
}
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    const sameHost = origin?.host === request.headers.get("host") && origin.protocol === target.protocol;
    const loopbackAlias = process.env.NODE_ENV === "development" && origin &&
      ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) && origin.port === target.port && origin.protocol === target.protocol;
    if (!sameHost && !loopbackAlias) return reply({ ok: false, message: "İstek doğrulanamadı." }, 403);
    const status = await engineStatus(); if (!status.enabled || !status.configured) return reply({ ok: false, message: "Bu hizmet henüz etkin değil." }, 503);
    const user = await owner(request);
    assertRateLimit({ key: clientKeyFromRequest(request, "request.assistant"), limit: 30, windowMs: 60_000 });
    assertRateLimit({ key: `request.assistant:${user}`, limit: 100, windowMs: 3_600_000 });
    const text = await request.text(); if (text.length > 25_000) throw new ConversationError("invalid");
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || typeof body.id !== "string") throw new ConversationError("invalid");
    assertId(body.id);
    // Old clients displayed a different rate. Never interpret a stale or missing
    // price as consent to spend the current number of credits.
    const service = conversationService(user, body.trialOnly === true || body.maxCost !== MAIRA_COSTS.request);
    let view;
    if (body.action === "start" && typeof body.text === "string") view = await service.start(user, body.id, body.text, typeof body.selectedRootCategoryId === "string" ? body.selectedRootCategoryId : undefined);
    else if (body.action === "answer" && Number.isSafeInteger(body.revision) && typeof body.pendingId === "string" && typeof body.actionId === "string" && typeof body.text === "string" && typeof body.skipped === "boolean") {
      view = await service.answer(user, body.id, body.revision, body.pendingId, body.actionId, body.skipped ? "Bilmiyorum, bu konuyu geçiyorum." : body.text, body.skipped);
    } else if (body.action === "retry" && Number.isSafeInteger(body.revision)) view = await service.retry(user, body.id, body.revision);
    else throw new ConversationError("invalid");
    return reply({ ok: true, enabled: true, conversation: view });
  } catch (e) { return failure(e); }
}
