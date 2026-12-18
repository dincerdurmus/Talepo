import { hasAppOrigin } from "@/server/auth/app-origin";
import { assertRateLimit, userKey } from "@/lib/observability/rate-limit";
import { NextResponse } from "next/server";
import { requirePlatformAdmin, PlatformAuthorizationError } from "@/server/auth/require-platform-admin";
import { AuthenticationError, DatabaseUnavailableError } from "@/server/auth/require-user";
import { checkEngineConnection, engineStatus } from "@/server/request-understanding/engine/server";
import { EngineError } from "@/server/request-understanding/engine/client";
import { browserEngineStatus, browserConnectionSuccess, browserConnectionFailure } from "@/server/request-understanding/engine/browser-contract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function failed(error: unknown) {
  const status = error instanceof AuthenticationError ? 401 : error instanceof PlatformAuthorizationError ? 403 : error instanceof DatabaseUnavailableError ? 503 : error instanceof EngineError ? 502 : 500;
  return NextResponse.json(browserConnectionFailure(status), { status, headers: { "Cache-Control": "no-store" } });
}
export async function GET() {
  try {
    await requirePlatformAdmin("analytics.view");
    return NextResponse.json(browserEngineStatus(await engineStatus()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failed(error); }
}
export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin("billing.manage");
    assertRateLimit({ key: userKey("admin.engine", admin.id), limit: 5, windowMs: 60_000 });
    if (!hasAppOrigin(request)) return NextResponse.json({ ok: false, code: "invalid_origin" }, { status: 403 });
    const literal = await request.text();
    if (literal.length > 200) return NextResponse.json({ ok: false, code: "invalid_input" }, { status: 400 });
    let body: unknown;
    try { body = JSON.parse(literal); } catch { return NextResponse.json({ ok: false, code: "invalid_input" }, { status: 400 }); }
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 || !("action" in body) || body.action !== "check_connection") return NextResponse.json({ ok: false, code: "invalid_input" }, { status: 400 });
    // Model-availability GET only. This endpoint cannot generate buyer questions.
    await checkEngineConnection();
    return NextResponse.json(browserConnectionSuccess(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failed(error); }
}
