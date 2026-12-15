import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { checkRateLimit, userKey } from "@/lib/observability/rate-limit";
import { prisma } from "@/lib/prisma";
import { isDeclineReason } from "@/lib/request/decline-reasons";
import { requireUser, AuthenticationError } from "@/server/auth/require-user";
import { setCompanyDecline } from "@/server/request/decline-feedback";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const fail = (status: number) => new Response(null, { status });
  const site = request.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || !request.headers.get("x-talepo-workspace")) return fail(403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail(415);
  try {
    const { id } = await params;
    const user = await requireUser();
    if (!checkRateLimit({ key: userKey("request.decline", user.id), limit: 30, windowMs: 60_000 }).allowed)
      return fail(429);
    const workspace = await getCompanyContextOptions();
    if (!workspace.companyId || workspace.companyId !== request.headers.get("x-talepo-workspace")) return fail(403);
    const body = await request.json().catch(() => null);
    if (!body || !id || id.length > 128 || Object.keys(body).length !== 2 ||
        (body.reason !== null && !isDeclineReason(body.reason)) ||
        (body.previous !== null && !isDeclineReason(body.previous))) return fail(400);
    const ctx = await resolveEntitlements(user.id, workspace);
    if (ctx.subject.type !== "company" || ctx.subject.id !== workspace.companyId) return fail(403);
    const result = await prisma.$transaction(tx =>
      setCompanyDecline(tx, user.id, id, ctx, body.reason, body.previous));
    if (result === "denied") return fail(404);
    if (result === "stale") return fail(409);
    return new Response(null, { status: 204 });
  } catch (error) {
    return fail(error instanceof AuthenticationError ? 401 : 503);
  }
}
