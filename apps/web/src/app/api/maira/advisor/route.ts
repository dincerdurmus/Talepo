import { hasAppOrigin } from "@/server/auth/app-origin";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { assertRateLimitAsync } from "@/lib/observability/rate-limit";
import { DomainError } from "@/lib/observability/errors";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";
import { engineStatus } from "@/server/request-understanding/engine/server";
import { createGuide } from "@/server/maira-advisor/guide";
import { comparableHistory } from "@/server/maira-advisor/comparables";
import { consultationId, parseConsultation } from "@/server/maira-advisor/parse";
import type { AdvisorReport } from "@/lib/maira/advisor";

export const runtime = "nodejs";
export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
const fail = (message: string, status: number) => Response.json({ message }, { headers, status });

export async function POST(request: Request) {
  if (!hasAppOrigin(request) || request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail("İstek doğrulanamadı.", 403);
  }
  try {
    const { id: userId } = await requireUser();
    await assertUserCanAct(userId);
    await assertRateLimitAsync({ key: "maira:advice:" + userId, limit: 12, windowMs: 60_000 });
    const raw = await request.text();
    if (raw.length > 24000) return fail("Talep çok uzun. Lütfen ayrıntıları kısaltın.", 413);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return fail("Geçersiz istek.", 400); }
    const order = parseConsultation(body);
    if (!order) return fail("Talebi ve kredi tutarını kontrol edin. Kredi kullanılmadı.", 400);
    const status = await engineStatus();
    if (!status.enabled || !status.configured) return fail("Danışmanlık şu anda kapalı. Ücretsiz devam edebilirsiniz.", 503);

    const result = await withMairaCredits<AdvisorReport>(userId, "request", async () => {
      // The provider never receives other users' bids, budgets or conversations.
      const guide = await createGuide(order.input);
      let historyUnavailable = false;
      const history = await comparableHistory(userId, order.input).catch(() => {
        historyUnavailable = true;
        return null;
      });
      return { guide, history, historyUnavailable };
    }, () => true, order.maxCost, consultationId(userId, order.id));
    return Response.json({ report: result.value, remaining: result.remaining, trial: result.trial }, { headers });
  } catch (err) {
    if (err instanceof AuthenticationError) return fail("Danışmanlık için giriş yapın.", 401);
    if (err instanceof MairaCreditError) return fail(err.message, 409);
    if (err instanceof DomainError) return fail(err.userMessage, err.status);
    return fail("Öneri hazırlanamadı. Kredi düşülmedi. Ücretsiz devam edebilirsiniz.", 503);
  }
}
