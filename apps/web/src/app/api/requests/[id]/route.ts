import { DomainError } from "@/lib/observability/errors";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { NextResponse } from "next/server";
import { parseAvailableRequestInput } from "@/server/request/parse-available-request";

import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import {
  deleteRequest,
  RequestDeleteNotAllowedError,
} from "@/server/request/delete-request";
import {
  RequestValidationError,
} from "@/server/request/request-schema";
import { resolveJevBundle } from "@/server/request-decisions/resolve-jev-bundle";
import { updateRequest } from "@/server/request/update-request";
import { RequestEditConflict } from "@/server/request/revise-request";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    // Editing a draft publishes it, so enforce the same account controls as POST.
    await assertUserCanAct(user.id);
    const { id } = await context.params;
    const body = await request.json();
    /* Güncelleme de bir yazma yoludur: aynı demet burada da bir kez çekilir. */
    const decisionBundle = await resolveJevBundle(
      typeof body === "object" && body !== null
        ? ((body as Record<string, unknown>).rawInput as string | undefined) ??
            ((body as Record<string, unknown>).description as string | undefined)
        : null,
    );
    const input = await parseAvailableRequestInput(body, { decisionBundle });
    const updated = await updateRequest(user.id, id, input, {
      expectedUpdatedAt: body?.expectedUpdatedAt,
      offerVersion: typeof body?.offerVersion === "string" ? body.offerVersion : undefined,
      clearUserNote: body?.clearUserNote === true,
    });

    return NextResponse.json({
      ok: true,
      request: updated,
      redirectTo: `/panel/taleplerim/${updated.id}`,
    });
  } catch (error) {
    if (error instanceof RequestEditConflict) {
      return NextResponse.json({ ok: false, code: error.code, message: error.message, offerVersion: error.offerVersion }, { status: 409 });
    }
    const entitlementResponse = entitlementErrorResponse(error);
    if (entitlementResponse) return entitlementResponse;
    if (error instanceof DomainError) {
      return NextResponse.json({ ok: false, message: error.userMessage }, { status: error.status });
    }
    if (error instanceof AuthenticationError) {
      return NextResponse.json(
        { ok: false, message: error.message },
        { status: 401 },
      );
    }

    if (error instanceof RequestValidationError) {
      return NextResponse.json(
        { ok: false, message: error.message, issues: error.issues },
        { status: 400 },
      );
    }

    console.error("Talep güncellenemedi:", error);

    return NextResponse.json(
      {
        ok: false,
        message: "Talep güncellenirken beklenmeyen bir hata oluştu.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const deleted = await deleteRequest(user.id, id);

    return NextResponse.json({
      ok: true,
      request: deleted,
      message: "Talep silindi.",
      redirectTo: "/panel/taleplerim",
    });
  } catch (error) {
    const entitlementResponse = entitlementErrorResponse(error);
    if (entitlementResponse) return entitlementResponse;
    if (error instanceof AuthenticationError) {
      return NextResponse.json(
        { ok: false, message: error.message },
        { status: 401 },
      );
    }

    if (error instanceof RequestDeleteNotAllowedError) {
      return NextResponse.json(
        { ok: false, message: error.message },
        { status: 409 },
      );
    }

    if (error instanceof RequestValidationError) {
      return NextResponse.json(
        { ok: false, message: error.message, issues: error.issues },
        { status: 404 },
      );
    }

    console.error("Talep silinemedi:", error);

    return NextResponse.json(
      {
        ok: false,
        message: "Talep silinirken beklenmeyen bir hata oluştu.",
      },
      { status: 500 },
    );
  }
}
