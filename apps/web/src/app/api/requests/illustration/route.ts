import { hasAppOrigin } from "@/server/auth/app-origin";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { assertRateLimitAsync } from "@/lib/observability/rate-limit";
import { ILLUSTRATION_PRO_ONLY, illustrationPrompt, imageLimit } from "@/lib/request/illustration";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";
import { renderIllustration } from "@/server/ai/request-illustration";
import { checkJpeg, IllustrationInProgress, resolveIllustration } from "@/server/ai/illustration-library";
import { MairaCreditError, withMairaCredits } from "@/server/ai/maira-credits";

export const maxDuration = 110;
const error = (status: number, message: string) => Response.json({ message }, { status });
const unavailable = "Maira şu anda görsel hazırlayamıyor. Fotoğraf yükleyebilir veya görselsiz devam edebilirsiniz.";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

class IllustrationLimit extends Error {}

// The existing daily safety caps are independent of the Maira balance. An attempt
// id prevents retries of a completed or in-flight generation from being billed twice.
async function reserve(userId: string, draft: string, attempt: string, pro: boolean) {
  const id = randomUUID();
  const prefix = "illustration:" + draft;
  const feature = prefix + ":" + attempt;
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(48771031)`;
    if (await tx.aiUsage.findFirst({ where: { userId, feature }, select: { id: true } })) {
      throw new IllustrationLimit("Bu görsel için daha önce işlem yapıldı. Kütüphaneyi tekrar kontrol edin.");
    }
    const since = new Date(Math.floor((Date.now() + 10800000) / 86400000) * 86400000 - 10800000);
    const where = { feature: { startsWith: "illustration:" }, createdAt: { gte: since } };
    const total = await tx.aiUsage.count({ where });
    const today = await tx.aiUsage.count({ where: { ...where, userId } });
    const count = await tx.aiUsage.count({ where: { userId, feature: { startsWith: prefix } } });
    const limit = imageLimit(pro, count, today, total);
    if (limit) throw new IllustrationLimit(limit);
    await tx.aiUsage.create({ data: { id, userId, feature } });
    return { id, remaining: Math.min(3 - count, 11 - today, 99 - total) };
  });
}

export async function POST(req: Request) {
  if (!hasAppOrigin(req) || req.headers.get("content-type") !== "application/json") return error(403, unavailable);
  if (Number(req.headers.get("content-length")) > 12000) return error(413, unavailable);
  const user = await requireUser().catch(() => null);
  if (!user) return error(401, "Görsel seçmek için önce giriş yapın.");
  try { await assertUserCanAct(user.id); } catch { return error(403, unavailable); }
  const body = await req.json().catch(() => null);
  const lookup = body?.action === "lookup";
  const variant = body?.action === "variant";
  if (!illustrationPrompt(body?.facts) || typeof body?.draft !== "string" || !uuid.test(body.draft) ||
      (!lookup && ((!variant && body.action !== "generate") || typeof body.attempt !== "string" || !uuid.test(body.attempt)))) {
    return error(400, "Önce ürün bilgilerini tamamlayın.");
  }
  if (process.env.TALEPO_IMAGES_DISABLED === "true") return error(503, unavailable);
  try {
    await assertRateLimitAsync({
      key: (lookup ? "illustration-lookup:" : "illustration:") + user.id, limit: lookup ? 30 : 5, windowMs: 60000,
    });
  } catch { return error(429, "Biraz bekleyip tekrar deneyin."); }

  let remaining = 1;
  let receipt = "library";
  try {
    const pro = (await resolveEntitlements(user.id)).effectivePlanTier === "PROFESSIONAL";
    if (!lookup && !pro) {
      return Response.json({ code: "PROFESSIONAL_REQUIRED", message: ILLUSTRATION_PRO_ONLY }, { status: 403 });
    }
    const headers = { "Cache-Control": "private, no-store", "X-Maira-Can-Generate": pro ? "1" : "0" };
    // Cache hits require neither credits nor a configured AI provider. A second
    // check on "generate" captures an intervening library hit without spending.
    const result = await resolveIllustration(body.facts, lookup ? undefined : async prompt => {
      const config = await resolveEngineConfig();
      const key = config.apiKey;
      if (!config.enabled || !key || (config.baseUrl && config.baseUrl.replace(/\/+$/, "") !== "https://api.openai.com/v1")) {
        throw Error("Provider unavailable");
      }
      const slot = await reserve(user.id, body.draft, body.attempt, pro);
      try {
        const { value, remaining: balance } = await withMairaCredits(user.id, "illustration", async () =>
          checkJpeg(await renderIllustration(prompt, key)));
        remaining = slot.remaining;
        receipt = String(balance);
        return value;
      } catch (cause) {
        await prisma.aiUsage.deleteMany({ where: { id: slot.id, userId: user.id } }).catch(() => {});
        throw cause;
      }
    }, variant);
    if (!result) return new Response(null, { status: 204, headers });
    return new Response(new Uint8Array(result.bytes), { headers: {
      ...headers, "Content-Type": "image/jpeg", "X-Remaining": String(remaining),
      "X-Maira-Receipt": receipt,
    } });
  } catch (cause) {
    if (cause instanceof MairaCreditError || cause instanceof IllustrationLimit) return error(429, cause.message);
    if (cause instanceof IllustrationInProgress) return error(409, "Bu görsel hazırlanıyor. Biraz sonra kütüphaneyi tekrar kontrol edin.");
    return error(503, unavailable);
  }
}
