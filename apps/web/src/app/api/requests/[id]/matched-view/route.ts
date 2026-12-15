import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { checkRateLimit, userKey } from "@/lib/observability/rate-limit";
import { prisma } from "@/lib/prisma";
import { requireUser, AuthenticationError } from "@/server/auth/require-user";
import { recordMatchedView } from "@/server/request/record-matched-view";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || request.headers.get("x-talepo-detail") !== "visible") {
    return new Response(null, { status: 403 });
  }
  try {
    const { id } = await params;
    const user = await requireUser();
    if (!checkRateLimit({ key: userKey("request.matched-view", user.id), limit: 90, windowMs: 60_000 }).allowed) {
      return new Response(null, { status: 429 });
    }
    const workspace = await getCompanyContextOptions();
    if (workspace.companyId && workspace.companyId === request.headers.get("x-talepo-workspace")) {
      const ctx = await resolveEntitlements(user.id, workspace);
      if (ctx.subject.type === "company" && ctx.subject.id === workspace.companyId) {
        await recordMatchedView(prisma, user.id, id, ctx);
      }
    }
    // Do not tell the caller whether a particular match exists.
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof AuthenticationError) return new Response(null, { status: 401 });
    console.warn("[matched-view] Talep açılışı kaydedilemedi.");
    return new Response(null, { status: 503 });
  }
}
