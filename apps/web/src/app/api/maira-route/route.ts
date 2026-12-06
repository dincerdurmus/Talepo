import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { classifyMairaText } from "@/server/ai/maira-route";

export const runtime = "nodejs";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * MAIRA YÖNLENDİRME UCU (kurucu, 2026-12-06). Paneldeki Maira kutusunda
 * kuralların emin olamadığı cümleyi sınıflandırır; hiçbir şey yazmaz.
 * Aynı kaynaktan istek, dakikalık ve günlük sınırla korunur.
 */
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, code: "origin" }, 403);
    }
    assertRateLimit({ key: clientKeyFromRequest(request, "maira.route.min"), limit: 20, windowMs: 60_000 });
    assertRateLimit({ key: clientKeyFromRequest(request, "maira.route.day"), limit: 300, windowMs: 86_400_000 });
    const raw = await request.text();
    if (raw.length > 2_000) return reply({ ok: false, code: "invalid" }, 400);
    const body = JSON.parse(raw) as { text?: unknown; allowed?: unknown };
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 2 || text.length > 300) return reply({ ok: false, code: "invalid" }, 400);
    const allowed = Array.isArray(body.allowed)
      ? body.allowed.filter((key): key is string => typeof key === "string" && /^[a-z-]{2,30}$/u.test(key)).slice(0, 20)
      : [];
    const verdict = await classifyMairaText(text, allowed);
    return reply({ ok: true, verdict });
  } catch (error) {
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, code: "rate_limited" }, 429);
    }
    if (error instanceof AiToolUnavailable) return reply({ ok: false, code: error.code });
    return reply({ ok: false, code: "unavailable" });
  }
}
