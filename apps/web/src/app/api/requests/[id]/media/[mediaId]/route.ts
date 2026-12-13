import { NextResponse } from "next/server";

import {
  bindCorrelationFromRequest,
  correlationResponseHeaders,
  runWithCorrelationAsync,
} from "@/lib/observability/correlation";
import { DomainError, DomainErrorCode, safeErrorResponse } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest, userKey } from "@/lib/observability/rate-limit";
import { requireUser } from "@/server/auth/require-user";
import {
  readRequestMediaBytes,
  removeRequestMedia,
  setRequestMediaCover,
} from "@/server/request/request-media-service";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; mediaId: string }> };

/** Görselin baytı. Yetki request-media-core içindeki okuma sözleşmesidir. */
export async function GET(request: Request, { params }: Context) {
  const store = bindCorrelationFromRequest(request, { surface: "api.request.media.read" });

  return runWithCorrelationAsync(store, async () => {
    try {
      assertRateLimit({ key: clientKeyFromRequest(request, "request.media.read"), limit: 240, windowMs: 60_000 });
      const user = await requireUser();
      store.userId = user.id;
      assertRateLimit({ key: userKey("request.media.read", user.id), limit: 180, windowMs: 60_000 });

      const { id, mediaId } = await params;
      const file = await readRequestMediaBytes(user.id, id, mediaId);

      return new NextResponse(new Uint8Array(file.bytes), {
        status: 200,
        headers: {
          "Content-Type": file.mimeType,
          "Content-Length": String(file.byteLength),
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": "inline",
          ...correlationResponseHeaders(store),
        },
      });
    } catch (error) {
      return safeErrorResponse(error, {
        service: "request",
        event: "request.media.read.failed",
        correlationId: store.correlationId,
      });
    }
  });
}

/** Talep fotosu: `{ "cover": true }` bu görseli kapak yapar, `false` kapağı kaldırır. */
export async function PATCH(request: Request, { params }: Context) {
  const store = bindCorrelationFromRequest(request, { surface: "api.request.media.cover" });

  return runWithCorrelationAsync(store, async () => {
    try {
      assertRateLimit({ key: clientKeyFromRequest(request, "request.media.cover"), limit: 60, windowMs: 60_000 });
      const user = await requireUser();
      store.userId = user.id;

      const { id, mediaId } = await params;
      const body = (await request.json().catch(() => null)) as { cover?: unknown } | null;
      if (!body || typeof body.cover !== "boolean") {
        throw new DomainError({ code: DomainErrorCode.VALIDATION_FAILED, userMessage: "Geçersiz istek." });
      }
      const result = await setRequestMediaCover(user.id, id, body.cover ? mediaId : null);

      const res = NextResponse.json({ ok: true, ...result });
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) res.headers.set(k, v);
      return res;
    } catch (error) {
      return safeErrorResponse(error, {
        service: "request",
        event: "request.media.cover.failed",
        correlationId: store.correlationId,
      });
    }
  });
}

export async function DELETE(request: Request, { params }: Context) {
  const store = bindCorrelationFromRequest(request, { surface: "api.request.media.delete" });

  return runWithCorrelationAsync(store, async () => {
    try {
      assertRateLimit({ key: clientKeyFromRequest(request, "request.media.delete"), limit: 60, windowMs: 60_000 });
      const user = await requireUser();
      store.userId = user.id;

      const { id, mediaId } = await params;
      await removeRequestMedia(user.id, id, mediaId);

      const res = NextResponse.json({ ok: true });
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) res.headers.set(k, v);
      return res;
    } catch (error) {
      return safeErrorResponse(error, {
        service: "request",
        event: "request.media.delete.failed",
        correlationId: store.correlationId,
      });
    }
  });
}
