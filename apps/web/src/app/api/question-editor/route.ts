import { NextResponse } from "next/server";

import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest } from "@/lib/observability/rate-limit";
import { AiToolUnavailable } from "@/server/ai/openai-json-core";
import { editQuestionsForText } from "@/server/ai/question-editor";

export const runtime = "nodejs";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * SORU EDİTÖRÜ UCU (kurucu, 2026-12-06). Önce gizli ölçüldü (300 cümle);
 * kurucu sonucu görüp sayfaya bağlattı. Uç, cümleden kural motorunun soru
 * planını kurar ve yapay zekânın düzenlemesini yanına koyar; hiçbir talebi
 * değiştirmez, hiçbir şey yazmaz. Sayfa kendi son kategorisini gönderebilir;
 * yalnız bilinen kök kabul edilir, soru listesi istemciden okunmaz. Giriş gerekmez (talep üyelikten önce
 * yazılır); aynı kaynaktan istek, dakikalık ve günlük sınırla korunur.
 */
export async function POST(request: Request) {
  try {
    const target = new URL(request.url);
    const originValue = request.headers.get("origin");
    const origin = originValue ? new URL(originValue) : null;
    if (!origin || origin.host !== request.headers.get("host") || origin.protocol !== target.protocol) {
      return reply({ ok: false, code: "origin" }, 403);
    }
    assertRateLimit({ key: clientKeyFromRequest(request, "question.editor.min"), limit: 40, windowMs: 60_000 });
    assertRateLimit({ key: clientKeyFromRequest(request, "question.editor.day"), limit: 600, windowMs: 86_400_000 });
    const raw = await request.text();
    if (raw.length > 4_000) return reply({ ok: false, code: "invalid" }, 400);
    const body = JSON.parse(raw) as { text?: unknown; categoryId?: unknown; needType?: unknown };
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (text.length < 2 || text.length > 600) return reply({ ok: false, code: "invalid" }, 400);
    const categoryId =
      typeof body.categoryId === "string" && /^[a-z0-9-]{2,40}$/u.test(body.categoryId) ? body.categoryId : null;
    const needType =
      typeof body.needType === "string" && /^[a-z_-]{2,30}$/u.test(body.needType) ? body.needType : null;
    const startedAt = Date.now();
    const { plan, edit } = await editQuestionsForText(text, categoryId, needType);
    return reply({ ok: true, plan, edit, durationMs: Date.now() - startedAt });
  } catch (error) {
    if (error instanceof DomainError && error.code === DomainErrorCode.RATE_LIMITED) {
      return reply({ ok: false, code: "rate_limited" }, 429);
    }
    if (error instanceof AiToolUnavailable) return reply({ ok: false, code: error.code });
    return reply({ ok: false, code: "unavailable" });
  }
}
