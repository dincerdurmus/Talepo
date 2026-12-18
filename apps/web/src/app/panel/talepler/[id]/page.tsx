import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Crown,
  MapPin,
  Sparkles,
  Zap,
} from "lucide-react";

import { canMutateCompanyWorkspace } from "@/lib/membership/company-permissions";
import { CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";
import { buildOutgoingOffersPath } from "@/lib/offer/outgoing-offer-inbox";
import { OfferExistingStatus } from "@/components/panel/OfferExistingStatus";
import { OfferDraftSuggestion } from "@/components/panel/OfferDraftSuggestion";
import { OfferIntelligenceCard } from "@/components/panel/OfferIntelligenceCard";
import { MatchedRequestView } from "@/components/panel/MatchedRequestView";
import { RequestBriefCard } from "@/components/panel/RequestBriefCard";
import { RequestChangeBanner } from "@/components/panel/RequestChangeBanner";
import { DeclineFeedback } from "@/components/panel/DeclineFeedback";
import { getCompanyDecline } from "@/server/request/decline-feedback";
import { SmartMatchPanel } from "@/components/panel/SmartMatchPanel";
import { WatchlistToggle } from "@/components/panel/WatchlistToggle";
import { OfferSendCta } from "@/components/panel/OfferSendCta";
import { ComplaintForm } from "@/components/panel/ComplaintForm";
import { CategoryVisualThumb } from "@/components/visuals/CategoryVisualThumb";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { PlanetCover } from "@/components/visuals/PlanetCover";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";
import { displayRequestFieldValue } from "@/lib/field-display";
import { canAccessRequest } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { hasFeature } from "@/lib/membership/entitlements";
import { assessCompanyProfileReadiness } from "@/lib/monetization/company-profile-readiness";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { offerFormHref } from "@/lib/panel/offer-form-href";
import { splitEditorialRequestDescription } from "@/lib/panel/editorial-request-description";
import { prisma } from "@/lib/prisma";
import { UnavailableRequestNotice } from "./not-found";
import { publicRequestExpiryFilter, requestPublicationState } from "@/server/request/public-visibility";
import { requireUser } from "@/server/auth/require-user";
import { listRequestMediaForDisplay } from "@/server/request/request-media-service";
import { RequestMediaGallery } from "@/components/request/RequestMediaGallery";
import { findSupplierOfferOnRequest } from "@/server/offer/offer-service";
import { getRequestOfferIntelligence } from "@/server/monetization/offer-intelligence";
import { matchCompanyToRequest } from "@/server/monetization/smart-matching";

export default async function ExploreRequestDetailPage({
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
  const { id } = await params;
  const query = await searchParams;
  const attributionTouch =
    typeof query.acq === "string" && query.acq.trim()
      ? query.acq.trim()
      : null;

  // Minimal fetch first — authorization before loading sensitive fields.
  // Opportunity cards use this canonical Request.id surface; the owner
  // filter lives on offer submission, not on viewing a published request.
  const preview = await prisma.request.findFirst({
    where: {
      id,
      deletedAt: null,
      isModerationHidden: false,
      categoryPausedAt: null, category: { isActive: true },
      AND: [publicRequestExpiryFilter()],
      status: {
        in: ["PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"],
      },
    },
    select: {
      id: true,
      title: true,
      isUrgent: true,
      publishedAt: true,
      createdAt: true,
      visibleToSuppliersAt: true,
      category: { select: { name: true, slug: true } },
      coverImageUrl: true,
    },
  });

  if (!preview) {
    // Only reveal the former category to a supplier who already had access
    // in the current workspace. All other unavailable ids have the same UI.
    const workspaceId = entitlements.subject.type === "company" ? entitlements.subject.id : null;
    const previous = await prisma.request.findFirst({
      where: {
        id, deletedAt: null, isModerationHidden: false, publishedAt: { not: null },
        categoryPausedAt: null, category: { isActive: true },
        status: { in: ["EXPIRED", "PUBLISHED", "RECEIVING_OFFERS"] },
        OR: [
          { offers: { some: {
            companyId: workspaceId, ...(workspaceId ? {} : { submittedById: user.id }),
            status: { not: "DRAFT" }, isModerationHidden: false,
          } } },
          ...(workspaceId ? [{ matches: { some: { companyId: workspaceId } } }] : []),
        ],
      },
      select: {
        status: true, expiresAt: true, publishedAt: true, visibleToSuppliersAt: true,
        category: { select: { slug: true } },
      },
    });
    if (previous && canAccessRequest(entitlements, previous) &&
        requestPublicationState(previous).status === "EXPIRED") {
      return <UnavailableRequestNotice categorySlug={previous.category.slug} />;
    }
    notFound();
  }

  const isLocked = !canAccessRequest(entitlements, preview);

  if (isLocked) {
    return (
      <>
        <DetailHeader locked />
        <section className="py-3 sm:py-4">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <CategoryVisualThumb
              categorySlug={preview.category.slug}
              categoryName={preview.category.name}
              coverImageUrl={preview.coverImageUrl}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-[#006b5d]">
                  {preview.category.name}
                </span>
                {preview.isUrgent && (
                  <span className="rounded-full bg-[#ffe8cc] px-3 py-1.5 text-xs font-semibold text-[#9a5b00]">
                    Acil alıcı
                  </span>
                )}
              </div>
              <h1 className="mt-2 max-w-4xl text-[28px] leading-tight font-[360] tracking-[-0.045em] [overflow-wrap:anywhere] sm:text-[40px]">
                {preview.title}
              </h1>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#48645f]">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" />
                  {formatDate(preview.publishedAt ?? preview.createdAt)}
                </span>
              </div>
            </div>
          </div>
        </section>
        <LockedRequestPreview visibleAt={preview.visibleToSuppliersAt} />
      </>
    );
  }

  const request = await prisma.request.findFirst({
    where: { id: preview.id },
    include: {
      category: { select: { name: true, slug: true } },
      createdBy: { select: { name: true, city: true } },
      fieldValues: {
        orderBy: { field: { sortOrder: "asc" } },
        include: { field: true },
      },
      _count: { select: { offers: true, matches: true } },
    },
  });

  if (!request) notFound();

  /* Örnek görseller talebin DETAYIDIR; kilitli önizleme yukarıda döndüğü için buraya yalnız detayı görebilen gelir. */
  const requestMedia = await listRequestMediaForDisplay(request.id);

  const categorySlug = request.category.slug;
  const existingOffer = await findSupplierOfferOnRequest(user.id, request.id);
  const isRequestOwner = request.createdById === user.id;
  const offerIntelligence = isRequestOwner
    ? null
    : await getRequestOfferIntelligence({
        userId: user.id,
        requestId: request.id,
      });
  const teklifHref = offerFormHref(request.id, attributionTouch);
  const requestOpenForOffers =
    request.status === "PUBLISHED" || request.status === "RECEIVING_OFFERS";
  const canWrite = entitlements.subject.type !== "company" ||
    canMutateCompanyWorkspace(entitlements.companyRole);
  const canCreateFreshOffer =
    !existingOffer ||
    ["REJECTED", "WITHDRAWN", "EXPIRED"].includes(existingOffer.status);

  const companyId =
    entitlements.subject.type === "company" ? entitlements.subject.id : null;
  const hasSmartMatching = hasFeature(entitlements.features, "smart_matching");
  const hasWatchlist = hasFeature(entitlements.features, "watchlist");

  const [companyProfile, watchlistItem, requestChanges, smartMatch, decline] =
    companyId
      ? await Promise.all([
          prisma.company.findFirst({
            where: { id: companyId, deletedAt: null },
            select: {
              city: true,
              description: true,
              _count: { select: { categories: true } },
            },
          }),
          hasWatchlist
            ? prisma.opportunityWatchlistItem.findUnique({
                where: {
                  companyId_requestId: {
                    companyId,
                    requestId: request.id,
                  },
                },
                select: { id: true },
              })
            : Promise.resolve(null),
          hasWatchlist
            ? prisma.requestChange.findMany({
                where: { requestId: request.id },
                orderBy: { createdAt: "desc" },
                take: 5,
              })
            : Promise.resolve([]),
          hasSmartMatching
            ? matchCompanyToRequest(companyId, request.id)
            : Promise.resolve(null),
          canWrite && !existingOffer && !isRequestOwner && requestOpenForOffers && companyId !== request.companyId
            ? getCompanyDecline(prisma, user.id, request.id, entitlements)
            : Promise.resolve(null),
        ])
      : [null, null, [], null, null];

  const profileReadiness = companyProfile
    ? assessCompanyProfileReadiness({
        city: companyProfile.city,
        description: companyProfile.description,
        categoryCount: companyProfile._count.categories,
      })
    : null;

  const description =
    request.professionalDescription || request.description;
  const matchedCompanyCount = request._count.matches;
  const { budgetMin, budgetMax, currency } = request;
  const budgetTitle = !budgetMin && budgetMax ? "Bütçe üst sınırı"
    : !budgetMax && budgetMin ? "Bütçe alt sınırı" : "Bütçe";
  const amount = budgetMax ?? budgetMin;
  const budgetLabel = budgetMin && budgetMax && Number(budgetMin) !== Number(budgetMax)
    ? `${money(budgetMin, currency)} – ${money(budgetMax, currency)}`
    : amount != null ? money(amount, currency) : null;
  const attributeRows: Array<{ id: string; label: string; value: string }> = [];
  if (request.city) {
    attributeRows.push({
      id: "city",
      label: "Teslimat yeri",
      value: request.city,
    });
  }
  if (budgetLabel) {
    attributeRows.push({
      id: "budget",
      label: "Bütçe",
      value: budgetLabel,
    });
  }
  /*
    AYNI BİLGİ İKİ SATIR OLMAZ (kurucu, 2026-12-01, canlı talep ekranı).
    Konum ve bütçe yukarıda ortak satır olarak yazılır; talep bu ikisini alan
    cevabı olarak da taşıyabilir ve ekranda "Bütçe ₺10.000" ile "Bütçe 10.000
    TL", "Teslimat yeri İstanbul" ile "Konum İstanbul" alt alta çıkıyordu.
    Ortak satırı yazılmış olanın alan satırı atlanır.
  */
  const shownAsCommon = new Set<string>();
  if (request.city) shownAsCommon.add("city");
  if (budgetLabel) shownAsCommon.add("budget");
  for (const value of request.fieldValues) {
    if (shownAsCommon.has(value.field.key)) continue;
    attributeRows.push({
      id: value.id,
      label: value.field.label,
      value: displayRequestFieldValue({
        ...value,
        categoryId: categorySlug,
      }),
    });
  }

  const editorial = splitEditorialRequestDescription(description, attributeRows);
  // Location and budget are shown in the header, but still participate in description deduplication.
  const details = attributeRows.filter(({ id }) => id !== "city" && id !== "budget");
  const cover = resolvePlanetCover({ city: request.city, district: request.district });
  const location = request.city?.includes("/") || request.city === request.district
    ? request.city
    : [request.district, request.city].filter(Boolean).join(", ");

  return (
    <article className="min-w-0 text-[#102c2a] [overflow-wrap:anywhere]" data-testid="supplier-request-detail">
      {companyId && !isRequestOwner && requestOpenForOffers && companyId !== request.companyId && (
        <MatchedRequestView requestId={request.id} companyId={companyId} />
      )}
      <DetailHeader locked={false} open={requestOpenForOffers} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] lg:gap-9">
        <div className="relative aspect-[1.9] w-full overflow-hidden rounded-[21px]">
          {request.coverImageUrl || cover.kind === "il" ? (
            <RequestGeoCover
              title={request.title}
              categorySlug={categorySlug}
              city={request.city}
              district={request.district}
              coverImageUrl={request.coverImageUrl}
              animated
              eager
            />
          ) : (
            <PlanetCover
              cover={cover}
              accent={planetCoverAccent(categorySlug)}
              animated
              labelAtSignal
              eager
              className="absolute inset-0"
            />
          )}
        </div>

        <section className="flex min-w-0 flex-col self-stretch">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#006b5d]">
            {request.category.name}
            {requestOpenForOffers && request.isUrgent && (
              <span className="rounded-full bg-[#fff1d6] px-2.5 py-1 text-xs text-[#8d5015]">Acil alıcı</span>
            )}
            {request.isFeatured && (
              <span className="rounded-full bg-[#d9f1eb] px-2.5 py-1 text-xs">Öne çıkan</span>
            )}
          </div>
          <h1 className="mt-2 text-[clamp(30px,2.8vw,40px)] leading-[1.15] font-[350] tracking-[-0.047em]">
            {request.title}
          </h1>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[15px] text-[#48645f]">
            {location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={17} strokeWidth={1.6} className="shrink-0" aria-hidden />{location}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={16} strokeWidth={1.6} aria-hidden />
              {formatDate(request.publishedAt ?? request.createdAt)}
            </span>
          </p>

          <dl className="my-5 flex flex-wrap gap-x-7 gap-y-3 border-t border-[#d6e4df] pt-4 tabular-nums lg:my-6">
            {budgetLabel && <SignalStat label={budgetTitle} value={budgetLabel} />}
            <SignalStat label="Teklif" value={String(request._count.offers)} />
            <SignalStat label="Eşleşen firma" value={String(matchedCompanyCount)} />
          </dl>
          <div className="mt-auto [&>section]:shadow-none [&>section>div]:flex-col [&>section>div]:items-start">
            {isRequestOwner ? (
              <p className="rounded-[16px] border border-teal-900/8 bg-white px-4 py-3 text-sm text-teal-950/65">
                Bu sizin talebiniz.{" "}
                <Link href={`/panel/taleplerim/${request.id}`} className="font-medium text-teal-800 hover:underline">
                  Talebimi yönet
                </Link>
              </p>
            ) : !requestOpenForOffers && existingOffer?.status !== "ACCEPTED" ? (
              <p className="rounded-[16px] border border-teal-900/8 bg-white px-4 py-3 text-sm text-teal-950/75">
                Alıcı bir teklif seçti. Bu talep artık teklif almıyor.{" "}
                <Link href="/panel/talepler" className="font-medium text-teal-800 hover:underline">
                  Açık talepleri gör
                </Link>
              </p>
            ) : existingOffer && !canCreateFreshOffer ? (
              <OfferExistingStatus
                status={existingOffer.status}
                reviseHref={
                  canWrite && ["SUBMITTED", "VIEWED"].includes(existingOffer.status)
                    ? teklifHref
                    : undefined
                }
                messagesHref={
                  existingOffer.conversation?.id &&
                  existingOffer.status === "ACCEPTED"
                    ? `/panel/mesajlar/${existingOffer.conversation.id}`
                    : undefined
                }
              />
            ) : !canWrite ? (
              <CompanyReadOnlyNotice />
            ) : existingOffer && canCreateFreshOffer ? (
              <OfferExistingStatus status={existingOffer.status} newOfferHref={teklifHref} />
            ) : (
              <OfferSendCta href={teklifHref} />
            )}
            {companyId && decline ? (
              <DeclineFeedback key={decline.matchId + decline.reason} companyId={companyId}
                requestId={request.id} initialReason={decline.reason} />
            ) : null}
            {!isRequestOwner && existingOffer ? (
              <Link
                href={buildOutgoingOffersPath({ filter: "all", teklif: existingOffer.id })}
                className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-teal-800 hover:underline"
              >
                Teklifimi görüntüle
              </Link>
            ) : null}
          </div>
        </section>
      </div>

      <div className="mt-7 grid items-start gap-6 border-t border-[#d6e4df] pt-6 lg:mt-10 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] lg:gap-9 lg:pt-9">
        <section className="min-w-0 text-[16px] leading-relaxed text-[#395651] sm:text-[17px]">
          <h2 className="mb-3 text-[23px] leading-tight font-[390] tracking-[-0.035em] text-[#102c2a]">
            Talep açıklaması
          </h2>
          {editorial.lead && <p>{editorial.lead}</p>}
          {editorial.body && <p className="mt-3 whitespace-pre-line">{editorial.body}</p>}
          {editorial.textCriteria.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 pl-5 marker:text-[#007462]">
              {editorial.textCriteria.map((item) => <li key={item}>{item}</li>)}
            </ul>
          )}
          {details.length > 0 && (
            <dl className="mt-5 divide-y divide-[#deebe7] text-[15px] sm:text-base">
              {details.map((row) => (
                <div key={row.id} className="flex items-baseline justify-between gap-4 py-3">
                  <dt className="text-[#48645f]">{row.label}</dt>
                  <dd className="max-w-[65%] text-right text-[#102c2a]">{row.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {editorial.expectations && (
            <div className="mt-5 rounded-2xl bg-[#e3f3ee] p-4">
              <h3 className="mb-1 font-medium text-[#08594b]">Teklifte beklenenler</h3>
              <p>{editorial.expectations}</p>
            </div>
          )}
          <RequestMediaGallery requestId={request.id} items={requestMedia} />
        </section>
        <aside className="min-w-0 empty:hidden [&_section]:shadow-none">
          {!isRequestOwner ? (
            <section className="rounded-[21px] bg-linear-to-br from-[#0b4940] to-[#032b26] p-5 text-white sm:p-6">
              <h2 className="mb-3 flex items-center gap-2 text-xl font-[420] tracking-[-0.035em]">
                <Sparkles size={18} className="text-[#83f4d9]" aria-hidden />
                Talep özeti
              </h2>
              <RequestBriefCard
                requestId={request.id}
                enabled={entitlements.features.ai_offer_assistant === true}
              />
            </section>
          ) : null}

          {hasSmartMatching ? (
            <SmartMatchPanel
              score={smartMatch?.score ?? 0}
              reasons={smartMatch?.reasons ?? []}
              profileIncomplete={Boolean(profileReadiness && !profileReadiness.ready)}
              missingProfileFields={profileReadiness?.missing ?? []}
            />
          ) : null}

          {hasWatchlist && watchlistItem && requestChanges.length > 0 ? (
            <RequestChangeBanner
              changes={requestChanges.map((c) => ({
                field: c.field,
                oldValue: c.oldValue,
                newValue: c.newValue,
              }))}
            />
          ) : null}

          {companyId ? (
            <WatchlistToggle
              requestId={request.id}
              initialWatchlisted={Boolean(watchlistItem)}
              entitled={hasWatchlist}
            />
          ) : null}
        </aside>
      </div>

      {offerIntelligence ? (
        <OfferIntelligenceCard
          intelligence={offerIntelligence}
          requestId={request.id}
        />
      ) : null}

      {!isRequestOwner &&
      canWrite && requestOpenForOffers && canCreateFreshOffer &&
      entitlements.features.ai_offer_assistant ? (
        <OfferDraftSuggestion
          requestTitle={request.title}
          requestDescription={description}
          categoryName={request.category.name}
          teklifHref={teklifHref}
        />
      ) : null}

      <div className="mt-7">
        <ComplaintForm
          subjectType="REQUEST"
          subjectId={request.id}
          targetUserId={request.createdById}
        />
      </div>
    </article>
  );
}

function DetailHeader({ locked, open }: { locked: boolean; open?: boolean }) {
  return (
    <header className="-mt-3 mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:mb-4">
      <Link
        href="/panel/talepler"
        className="inline-flex min-h-11 items-center gap-2 text-[#006b5d] hover:underline"
      >
        <ArrowLeft size={18} strokeWidth={1.6} aria-hidden />
        Talepler
      </Link>
      <span className={`inline-flex items-center gap-2 text-sm ${open ? "text-[#006b5d]" : "text-[#48645f]"}`}>
        <span className="size-2 rounded-full bg-current" aria-hidden />
        {locked ? "Kilitli önizleme" : open ? "Açık talep" : "Teklife kapalı"}
      </span>
    </header>
  );
}

function SignalStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-[#48645f]">{label}</dt>
      <dd className="mt-1 text-[21px] leading-tight font-[430] tracking-[-0.035em] sm:text-[23px]">{value}</dd>
    </div>
  );
}

function LockedRequestPreview({ visibleAt }: { visibleAt: Date | null }) {
  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_360px]">
      <section className="rounded-[21px] border border-[#d6e4df] bg-white p-5 text-[#102c2a] sm:p-7">
        <h2 className="text-2xl font-[390] tracking-tight">Sınırlı önizleme</h2>
        <p className="mt-3 leading-relaxed text-[#48645f]">
          Bu talep henüz standart erişime açılmadı. Erişim açıldığında açıklamayı,
          teknik detayları ve bütçeyi görüp teklif verebilirsiniz.
        </p>
        {visibleAt && (
          <p className="mt-4 rounded-xl bg-[#eff7f4] p-4">
            Standart erişim {formatDateTime(visibleAt)} tarihinde açılır.
          </p>
        )}
      </section>
      <aside className="rounded-[21px] bg-[#e3f3ee] p-5 text-[#102c2a] sm:p-7">
        <h2 className="flex items-center gap-2 text-xl font-[430]">
          <Crown size={19} aria-hidden /> Anında erişim
        </h2>
        <p className="mt-3 text-[#395651]">
          Profesyonel üyeler yeni talepleri hemen görüp teklif verebilir.
        </p>
        <Link href="/panel/plan" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#006b5d] px-5 text-white hover:bg-[#00574b]">
          <Zap size={16} aria-hidden /> Profesyonel&apos;e geç
        </Link>
      </aside>
    </div>
  );
}

function money(value: { toString(): string }, currency: string) {
  const amount = Number(value).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return `${amount} ${currency === "TRY" ? "TL" : currency}`;
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
