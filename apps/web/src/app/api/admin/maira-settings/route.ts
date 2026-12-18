import { checkRateLimitAsync, userKey } from "@/lib/observability/rate-limit";
import { parseMairaUpdate, saveMairaSettings } from "@/server/admin/maira-settings";
import { hasAppOrigin } from "@/server/auth/app-origin";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

export const runtime = "nodejs";

function reply(status: number, message: string) {
  return Response.json({ ok: status === 200, message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readUpdate(request: Request) {
  const limit = 2048;
  if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.length;
  }
  return parseMairaUpdate(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))));
}

export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin("billing.manage");
    if (admin.platformRole !== "SUPER_ADMIN" || !hasAppOrigin(request)) {
      return reply(403, "Bu işlem için yetkiniz yok.");
    }
    const rate = await checkRateLimitAsync({ key: userKey("admin.maira.settings", admin.id), limit: 8, windowMs: 60_000 });
    if (!rate.allowed) return reply(429, "Bir dakika bekleyip tekrar deneyin.");
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply(415, "Geçersiz istek biçimi.");
    }
    const update = await readUpdate(request).catch(() => null);
    if (!update) return reply(400, "Anahtarı veya bütçe tutarını kontrol edin.");
    const result = await saveMairaSettings(admin.id, update);
    return reply(result.status, result.message);
  } catch (error) {
    if (error instanceof AuthenticationError) return reply(401, "Yeniden giriş yapın.");
    if (error instanceof PlatformAuthorizationError) return reply(403, "Yönetici yetkinizi ve ikinci doğrulamayı kontrol edin.");
    return reply(503, "Maira ayarları kaydedilemedi. Sunucu yapılandırmasını kontrol edin.");
  }
}
