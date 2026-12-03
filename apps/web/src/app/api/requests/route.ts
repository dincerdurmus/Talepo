import { NextResponse } from "next/server";

import { EntitlementError } from "@/lib/membership/types";
import {
  bindCorrelationFromRequest,
  correlationResponseHeaders,
  runWithCorrelationAsync,
} from "@/lib/observability/correlation";
import { safeErrorResponse } from "@/lib/observability/errors";
import { readIdempotencyKeyFromRequest } from "@/lib/observability/idempotency";
import {
  assertRateLimit,
  clientKeyFromRequest,
  userKey,
} from "@/lib/observability/rate-limit";
import { resolveJevBundle } from "@/server/request-decisions/resolve-jev-bundle";
import { isLocalRequestPreview } from "@/server/request/local-preview";
import {
  parseJsonObject,
  RequestValidationError,
} from "@/server/request/request-schema";

function publishOperation(error: unknown): string {
  if (error instanceof Error && error.name === "AuthenticationError") return "publish.auth";
  if (error instanceof RequestValidationError) return "publish.validate";
  if (error instanceof EntitlementError) return "publish.entitlement";
  return "publish.create";
}

export async function POST(request: Request) {
  if (isLocalRequestPreview()) {
    return NextResponse.json({ ok: false, message: "Yerel denemede talepler yayımlanmaz. Konuşman taslak olarak korunur." }, { status: 409 });
  }
  const store = bindCorrelationFromRequest(request, { surface: "api.requests" });

  return runWithCorrelationAsync(store, async () => {
    try {
      const { requireUser } = await import("@/server/auth/require-user");
      const { assertUserCanAct } = await import("@/server/auth/assert-user-can-act");
      const { createRequest } = await import("@/server/request/create-request");
      const { parseAvailableRequestInput } = await import("@/server/request/parse-available-request");
      // Read the stream before auth/cookies so the body cannot be consumed twice.
      const rawBody = await request.text();

      assertRateLimit({
        key: clientKeyFromRequest(request, "request.publish"),
        limit: 20,
        windowMs: 60_000,
      });

      const user = await requireUser();
      await assertUserCanAct(user.id);
      store.userId = user.id;

      assertRateLimit({
        key: userKey("request.publish", user.id),
        limit: 10,
        windowMs: 60_000,
      });

      const body = parseJsonObject(rawBody);
      /**
       * KARAR DEMETİ BİR KEZ, EN DIŞTA (2026-09-21). Sözleşme senkron olduğu
       * için ağ çağrısı yalnız burada yapılır; kapsam kapısı da, akışın geri
       * kalanı da aynı demeti okur. Geçiş kapalıyken ya da anahtar yokken
       * `null` döner ve yerleşik motor karar verir.
       */
      const decisionBundle = await resolveJevBundle(
        typeof body === "object" && body !== null
          ? ((body as Record<string, unknown>).rawInput as string | undefined) ??
              ((body as Record<string, unknown>).description as string | undefined)
          : null,
      );
      /* Admin onaylı öğrenilen kalıplar sunucudaki kural motoruna yüklü olsun (kurucu, 2026-12-03). */
      try {
        const { loadLearnedRoutes } = await import("@/server/request-understanding/learned-routes-store");
        await loadLearnedRoutes();
      } catch {
        /* Liste yüklenemezse motor bugünkü gibi çalışır. */
      }
      /* Rehber markaları sunucuda da yüklü olsun: yazılan marka sayfadaki gibi tanınır (kurucu, 2026-12-03). */
      try {
        const { loadGuideBrands } = await import("@/server/ai/guide-brands-store");
        await loadGuideBrands();
      } catch {
        /* Liste yüklenemezse yalnız katalog markaları tanınır. */
      }
      const input = await parseAvailableRequestInput(body, { decisionBundle });
      const headerKey = readIdempotencyKeyFromRequest(request);
      const createdRequest = await createRequest(user.id, {
        ...input,
        idempotencyKey: headerKey ?? input.idempotencyKey,
      });

      const res = NextResponse.json(
        {
          ok: true,
          request: createdRequest,
          redirectTo: `/panel/taleplerim/${createdRequest.id}`,
        },
        { status: 201 },
      );
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) {
        res.headers.set(k, v);
      }
      return res;
    } catch (error) {
      const res = safeErrorResponse(error, {
        service: "request",
        event: "request.publish.failed",
        correlationId: store.correlationId,
        context: {
          operation: publishOperation(error),
        },
      });
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) {
        res.headers.set(k, v);
      }
      return res;
    }
  });
}
