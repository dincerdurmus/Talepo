import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { parseCompanyMatchPreference } from "@/lib/monetization/company-match-preference";
import { checkRateLimit, userKey } from "@/lib/observability/rate-limit";
import { prisma } from "@/lib/prisma";
import { requireUser, AuthenticationError } from "@/server/auth/require-user";
import { saveCompanyPreference } from "@/server/company/matching-preferences";

export async function PUT(request: Request) {
  const fail = (status: number, message: string) => Response.json({ ok: false, message }, { status });
  const site = request.headers.get("sec-fetch-site");
  const companyId = request.headers.get("x-talepo-workspace");
  if ((site && site !== "same-origin") || !companyId) return fail(403, "Firma seçimini doğrulayın.");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return fail(415, "Geçersiz veri biçimi.");
  try {
    const user = await requireUser();
    if (!checkRateLimit({ key: userKey("company.matching-preference", user.id), limit: 30, windowMs: 60_000 }).allowed)
      return fail(429, "Lütfen bir dakika sonra tekrar deneyin.");
    const workspace = await getCompanyContextOptions();
    if (workspace.companyId !== companyId) return fail(403, "Aktif firma değişti. Sayfayı yenileyin.");
    const body = await request.json().catch(() => null);
    const preference = parseCompanyMatchPreference(body?.preference);
    if (!body || Object.keys(body).length !== 2 || typeof body.categoryId !== "string" ||
        !body.categoryId || body.categoryId.length > 128 || (!preference && body.preference !== null))
      return fail(400, "Kategori ve tercihleri kontrol edin.");
    const ok = await prisma.$transaction(tx =>
      saveCompanyPreference(tx, user.id, companyId, body.categoryId, preference));
    if (!ok) return fail(403, "Firma sahibi yetkisini ve kayıtlı kategorileri kontrol edin.");
    return Response.json({ ok, preference });
  } catch (error) {
    return error instanceof AuthenticationError
      ? fail(401, "Lütfen tekrar giriş yapın.")
      : fail(503, "Tercihler kaydedilemedi. Tekrar deneyin.");
  }
}
