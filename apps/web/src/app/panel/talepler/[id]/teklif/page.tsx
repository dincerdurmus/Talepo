import { readOfferCost } from "@/lib/offer/offer-cost";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { OfferExistingStatus } from "@/components/panel/OfferExistingStatus";
import { ComplaintForm } from "@/components/panel/ComplaintForm";
import { OfferForm } from "@/components/panel/OfferForm";
import { CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";
import { canMutateCompanyWorkspace } from "@/lib/membership/company-permissions";
import { OfferRequestPreview } from "@/components/panel/OfferRequestPreview";
import { displayRequestFieldValue } from "@/lib/field-display";
import { canAccessRequest } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { toEntitlementDTO } from "@/lib/membership/serialize";
import { prisma } from "@/lib/prisma";
import { publicRequestExpiryFilter, requestPublicationState } from "@/server/request/public-visibility";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { requireUser } from "@/server/auth/require-user";
import { findSupplierOfferOnRequest } from "@/server/offer/offer-service";

export default async function OfferRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  const entitlements = await resolveEntitlements(
    user.id,
    await getCompanyContextOptions(),
  );
  const entitlementDto = toEntitlementDTO(entitlements);
  if (entitlements.subject.type === "company" && !canMutateCompanyWorkspace(entitlements.companyRole)) {
    return (
      <div className="space-y-4">
        <Link href="/panel/talepler" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-800">
          <ArrowLeft className="h-4 w-4" /> Taleplere dön
        </Link>
        <CompanyReadOnlyNotice />
      </div>
    );
  }
  const { id } = await params;
  const query = await searchParams;
  const attributionTouch =
    typeof query.acq === "string" && query.acq.trim()
      ? query.acq.trim()
      : null;

  const request = await prisma.request.findFirst({
    where: {
      id,
      deletedAt: null,
      isModerationHidden: false,
      categoryPausedAt: null, category: { isActive: true },
      AND: [publicRequestExpiryFilter()],
      createdById: { not: user.id },
      status: {
        in: ["PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"],
      },
    },
    select: {
      id: true,
      createdById: true,
      title: true,
      description: true,
      professionalDescription: true,
      city: true,
      budgetMin: true,
      budgetMax: true,
      currency: true,
      status: true,
      updatedAt: true,
      publishedAt: true,
      expiresAt: true,
      visibleToSuppliersAt: true,
      category: { select: { name: true, slug: true } },
      fieldValues: {
        orderBy: { field: { sortOrder: "asc" } },
        include: { field: true },
      },
    },
  });

  if (!request) notFound();
  if (!canAccessRequest(entitlements, request)) {
    redirect(`/panel/talepler/${id}`);
  }

  const existingOffer = await findSupplierOfferOnRequest(user.id, request.id);
  const awaitingResponse =
    existingOffer &&
    ["SUBMITTED", "VIEWED"].includes(existingOffer.status);
  const requestOpenForOffers =
    request.status === "PUBLISHED" || request.status === "RECEIVING_OFFERS";
  if (!requestOpenForOffers && existingOffer?.status !== "ACCEPTED") {
    redirect(`/panel/talepler/${request.id}`);
  }

  if (existingOffer?.status === "ACCEPTED") {
    return (
      <div className="mx-auto w-full max-w-3xl pb-8">
        <Link
          href={`/panel/talepler/${request.id}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[#006b5d] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Talebe dön
        </Link>
        <h1 className="mt-6 break-words text-xl font-semibold">{request.title}</h1>
        <div className="mt-4">
          <OfferExistingStatus
            status={existingOffer.status}
            messagesHref={
              existingOffer.conversation?.id &&
              existingOffer.status === "ACCEPTED"
                ? `/panel/mesajlar/${existingOffer.conversation.id}`
                : undefined
            }
          />
        </div>
      </div>
    );
  }

  const categorySlug = request.category.slug;
  const description =
    request.professionalDescription || request.description;
  const isRevise = Boolean(awaitingResponse && existingOffer);
  const expiresAt = requestPublicationState(request).expiresAt;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[560px] pb-8 text-[#0b2a26] lg:max-w-none">
      <div className="mb-4 flex items-center justify-between gap-4 lg:mb-8">
        <h1 className="text-[32px] font-[365] leading-tight tracking-[-.06em] lg:text-[44px]">
          {isRevise ? "Teklif notunu güncelle" : "Teklif ver"}
        </h1>
        <Link
          href={`/panel/talepler/${request.id}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium text-[#006b5d] hover:underline"
        >
          Talebi gör <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
      <Suspense
        fallback={
          <div className="rounded-2xl bg-[#f5f8f7] p-6 text-sm text-black/45">
            Form yükleniyor…
          </div>
        }
      >
        <OfferForm
          key={request.id}
          requestUpdatedAt={request.updatedAt.toISOString()}
          requestExpiresAt={expiresAt?.toISOString() ?? null}
          currency={request.currency}
          requestId={request.id}
          entitlements={entitlementDto}
          categorySlug={categorySlug}
          requestTitle={request.title}
          attributionTouch={attributionTouch}
          budgetMin={
            request.budgetMin ? Number(request.budgetMin) : null
          }
          existingOffer={
            isRevise && existingOffer
              ? {
                  id: existingOffer.id,
                  description: existingOffer.description,
                  amount: Number(existingOffer.amount),
                  currency: existingOffer.currency,
                  cost: readOfferCost(existingOffer),
                  deliveryDays: existingOffer.deliveryDays,
                  validUntil: existingOffer.validUntil?.toISOString() ?? null,
                  updatedAt: existingOffer.updatedAt.toISOString(),
                  title: existingOffer.title,
                  media: existingOffer.media,
                }
              : null
          }
        />
      </Suspense>
      <div className="mt-6 max-w-[560px] lg:mt-8">
        <OfferRequestPreview
          categoryName={request.category.name}
          title={request.title}
          city={request.city}
          description={description}
          requestId={request.id}
          briefEnabled={entitlements.features.ai_offer_assistant === true}
          budgetLabel={formatListingBudget(
            request.budgetMin,
            request.budgetMax,
            request.currency,
          )}
          fields={request.fieldValues.map((value) => ({
            id: value.id,
            label: value.field.label,
            value: displayRequestFieldValue({
              ...value,
              categoryId: categorySlug,
            }),
          }))}
        />
        <div className="opacity-80">
          <ComplaintForm
            subjectType="REQUEST"
            subjectId={request.id}
            targetUserId={request.createdById}
          />
          {existingOffer ? (
            <ComplaintForm subjectType="OFFER" subjectId={existingOffer.id} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
