import { NextResponse } from "next/server";
/* Denetim ücretli bir model çağrısıdır; bu içe aktarma çağrının maliyet kaydına düşmesini sağlar. */
import "@/server/ai/usage-log";

import {
  bindCorrelationFromRequest,
  correlationResponseHeaders,
  runWithCorrelationAsync,
} from "@/lib/observability/correlation";
import { DomainError, DomainErrorCode, safeErrorResponse } from "@/lib/observability/errors";
import { assertRateLimit, clientKeyFromRequest, userKey } from "@/lib/observability/rate-limit";
import { requireUser } from "@/server/auth/require-user";
import { attachRequestMedia, listRequestMedia } from "@/server/request/request-media-service";

export const runtime = "nodejs";

/** Sahibin kendi görsel listesi. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = bindCorrelationFromRequest(request, { surface: "api.request.media.list" });

  return runWithCorrelationAsync(store, async () => {
    try {
      assertRateLimit({ key: clientKeyFromRequest(request, "request.media.list"), limit: 120, windowMs: 60_000 });
      const user = await requireUser();
      store.userId = user.id;

      const { id } = await params;
      const media = await listRequestMedia(user.id, id);

      const res = NextResponse.json({ ok: true, media });
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) res.headers.set(k, v);
      return res;
    } catch (error) {
      return safeErrorResponse(error, {
        service: "request",
        event: "request.media.list.failed",
        correlationId: store.correlationId,
      });
    }
  });
}

/**
 * Talebe bir örnek görsel ekler. Her yükleme ücretli bir denetim çağrısıdır;
 * sınır bu yüzden teklif fotoğrafından dardır.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const store = bindCorrelationFromRequest(request, { surface: "api.request.media" });

  return runWithCorrelationAsync(store, async () => {
    try {
      assertRateLimit({ key: clientKeyFromRequest(request, "request.media"), limit: 20, windowMs: 60_000 });
      const user = await requireUser();
      store.userId = user.id;
      assertRateLimit({ key: userKey("request.media", user.id), limit: 10, windowMs: 60_000 });
      assertRateLimit({ key: userKey("request.media.hour", user.id), limit: 40, windowMs: 3_600_000 });

      const { id } = await params;
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        throw new DomainError({ code: DomainErrorCode.VALIDATION_FAILED, userMessage: "Görsel dosyası gerekli." });
      }

      const media = await attachRequestMedia(user.id, id, {
        bytes: Buffer.from(await file.arrayBuffer()),
        claimedMime: file.type || null,
        originalName: file.name || null,
      });

      const res = NextResponse.json({ ok: true, media }, { status: 201 });
      for (const [k, v] of Object.entries(correlationResponseHeaders(store))) res.headers.set(k, v);
      return res;
    } catch (error) {
      return safeErrorResponse(error, {
        service: "request",
        event: "request.media.attach.failed",
        correlationId: store.correlationId,
      });
    }
  });
}
