import { NextResponse } from "next/server";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import { prisma } from "@/lib/prisma";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";
import { REVIEW_CATEGORY_WHERE, requiresCategoryChoice } from "@/lib/request/review-correction";
import { REQUEST_REVIEW_MODERATION_CATEGORY } from "@/lib/request-understanding/publish-disposition";
import { writeAdminAudit } from "@/server/admin/audit";
import { requirePlatformAdmin, PlatformAuthorizationError } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";
import { restoredFieldAnswers } from "@/server/request/mapper";

const modes = { ANY: "Fark etmez", UNKNOWN: "Bilmiyorum", NOT_APPLICABLE: "Uygulanamaz" };
const headers = { "Cache-Control": "private, no-store" };
const unavailable = () => NextResponse.json({ ok: false, message: "Bu kayıt artık incelemede değil. Listeyi yenileyin." }, { status: 409, headers });

async function loadReview(caseId: string, request: Request) {
  const admin = await requirePlatformAdmin("moderation.view");
  if (!hasAdminPermission(admin.platformRole, "requests.view")) throw new PlatformAuthorizationError();
  const full = hasAdminPermission(admin.platformRole, "sensitive.view");
  const item = await prisma.moderationCase.findFirst({
    where: { id: caseId, subjectType: "REQUEST", category: REQUEST_REVIEW_MODERATION_CATEGORY, isComplaint: false, status: { in: ["OPEN", "INVESTIGATING"] } },
    select: { subjectId: true, details: true },
  });
  if (!item) return null;
  const held = await prisma.request.findFirst({
    where: { id: item.subjectId, deletedAt: null, status: REVIEW_HOLD_STATUS, moderationHiddenById: null, publishedAt: null },
    select: {
      id: true, requestNumber: true, title: true, updatedAt: true, createdById: true,
      category: { select: { name: true, slug: true, isActive: true } },
      rawInput: full, description: full, professionalDescription: full, country: full, city: full, district: full,
      budgetMin: full, budgetMax: full, currency: full, deadlineAt: full, isUrgent: full,
      createdBy: full && { select: { name: true } }, company: full && { select: { name: true } },
      media: full && { orderBy: { sortOrder: "asc" }, select: { id: true, isCover: true } },
    },
  });
  if (!held) return null;
  const base = {
    id: held.id, requestNumber: held.requestNumber, title: held.title, category: held.category,
    updatedAt: held.updatedAt.toISOString(), details: item.details,
    needsCategory: requiresCategoryChoice(item.details, held.category),
  };
  // No user-authored text, identity, attachments or commercial terms for limited roles.
  if (!full) return { ...base, content: null, categories: [] };
  const fields = await prisma.requestFieldValue.findMany({
    where: { requestId: held.id },
    orderBy: { field: { sortOrder: "asc" } },
    select: { field: { select: { label: true } }, textValue: true, numberValue: true, booleanValue: true, jsonValue: true, dateValue: true },
  });
  const categories = await prisma.category.findMany({
    where: REVIEW_CATEGORY_WHERE, select: { slug: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  await writeAdminAudit(prisma, {
    action: "SENSITIVE_DATA_VIEWED", actorId: admin.id, targetUserId: held.createdById, request,
    reason: "Yayın öncesi talep incelemesi", metadata: { caseId, requestId: held.id },
  });
  return {
    ...base, categories,
    content: {
      rawInput: held.rawInput, description: held.description, professionalDescription: held.professionalDescription,
      owner: held.createdBy.name, company: held.company?.name,
      location: [held.district, held.city, held.country].filter(Boolean).join(", "),
      budgetMin: held.budgetMin?.toString(), budgetMax: held.budgetMax?.toString(), currency: held.currency,
      deadline: held.deadlineAt?.toISOString(), urgent: held.isUrgent, media: held.media,
      fields: fields.map(({ field, ...row }) => {
        const answer = restoredFieldAnswers([{ ...row, key: "answer" }]).answer;
        const value = answer ? (answer.mode === "VALUE" ? answer.value : modes[answer.mode])
          : row.dateValue?.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })
            ?? (Array.isArray(row.jsonValue) ? row.jsonValue.join(", ") : null);
        return { label: field.label, value: value || "Belirtilmedi" };
      }),
    },
  };
}

export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof loadReview>>>;

export async function GET(request: Request, { params }: { params: Promise<{ caseId: string }> }) {
  try {
    const detail = await loadReview((await params).caseId, request);
    return detail ? NextResponse.json({ ok: true, detail }, { headers }) : unavailable();
  } catch (error) {
    const denied = error instanceof AuthenticationError || error instanceof PlatformAuthorizationError;
    return NextResponse.json({ ok: false, message: denied
      ? "Yönetici oturumunuzu ve yetkinizi kontrol edin." : "Talep içeriği alınamadı. Tekrar deneyin." },
      { status: denied ? 403 : 500, headers });
  }
}
