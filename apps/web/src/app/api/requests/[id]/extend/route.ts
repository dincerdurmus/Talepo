import { NextResponse } from "next/server";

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
