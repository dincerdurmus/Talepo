import { NextResponse } from "next/server";

import { DomainError } from "@/lib/observability/errors";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { entitlementErrorResponse } from "@/lib/api/entitlement-response";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import { extendRequest } from "@/server/request/extend-request";
import { RequestValidationError } from "@/server/request/request-schema";

/** Talebin yayın süresini uzatır. Gövde okunmaz; kapsam veritabanı satırından gelir. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    await assertUserCanAct(user.id);
    await assertSelectedCompanyWriteAccess(user.id);
    const { id } = await context.params;
    await request.text().catch(() => "");
    const extended = await extendRequest(user.id, id);
    return NextResponse.json({
      ok: true,
      request: extended,
      message: "Talebinizin süresi uzatıldı.",
    });
  } catch (error) {
    const entitlementResponse = entitlementErrorResponse(error);
    if (entitlementResponse) return entitlementResponse;
    if (error instanceof DomainError) {
      return NextResponse.json({ ok: false, message: error.userMessage }, { status: error.status });
    }
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, message: error.message }, { status: 401 });
    }
    if (error instanceof RequestValidationError) {
      return NextResponse.json(
        { ok: false, message: error.message, issues: error.issues },
        { status: 409 },
      );
    }
    console.error("Talep süresi uzatılamadı:", error);
    return NextResponse.json(
      { ok: false, message: "Talep süresi uzatılırken bir hata oluştu." },
      { status: 500 },
    );
  }
}
