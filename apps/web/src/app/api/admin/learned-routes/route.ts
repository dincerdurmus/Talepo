import { NextResponse } from "next/server";

import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";
import { decideLearnedRoute, listLearnedRoutes } from "@/server/request-understanding/learned-routes-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function failure(error: unknown) {
  if (error instanceof AuthenticationError) return reply({ ok: false, message: "Giriş gerekli." }, 401);
  if (error instanceof PlatformAuthorizationError) return reply({ ok: false, message: "Bu işlem için yetkiniz yok." }, 403);
  console.error("[admin/learned-routes]", error);
  return reply({ ok: false, message: "İşlem yapılamadı." }, 500);
}

/** ÖĞRENME LİSTESİ (kurucu, 2026-12-03). Kategori yönetimi yetkisi ve MFA ister. */
export async function GET() {
  try {
    await requirePlatformAdmin("categories.manage");
    return reply({ ok: true, routes: await listLearnedRoutes() });
  } catch (error) {
    return failure(error);
  }
}

/** Onayla, reddet ya da kararı geri al. Onay kalıbı hemen kural motoruna yükler. */
export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin("categories.manage");
    const body = (await request.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const action = body.action === "approve" || body.action === "reject" || body.action === "undo" ? body.action : null;
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(id) || !action) return reply({ ok: false, message: "Geçersiz istek." }, 400);
    const changed = await decideLearnedRoute(id, action, admin.id);
    if (changed === "conflict") return reply({ ok: false, message: "Bu ürün başka bir kategori için onaylı. Önce eski kararı geri alın." }, 409);
    if (changed === "inactive") return reply({ ok: false, message: "Kategori artık etkin değil. Kategori ayarlarını kontrol edin." }, 409);
    if (changed === "stale") return reply({ ok: false, message: "Karar değişti. Listeyi yenileyip tekrar deneyin." }, 409);
    if (changed === "missing") return reply({ ok: false, message: "Kayıt bulunamadı." }, 404);
    return reply({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
