import { BuyerRecovery } from "@/components/panel/my-requests/BuyerRecovery";
import { BuyerReorder } from "@/components/panel/my-requests/BuyerReorder";
import { PreviousPurchase } from "@/components/panel/my-requests/PreviousPurchase";
import { RequoteInvitations } from "@/components/panel/my-requests/RequoteInvitations";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { loadReorderSettings } from "@/server/request/reorder";
import { QuietHint } from "@/components/panel/QuietHint";
import { StockPreview } from "@/components/panel/StockPreview";
import { stockSummary } from "@/server/monetization/stock-signals";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { DeleteRequestButton } from "@/components/panel/DeleteRequestButton";
import { ComplaintForm } from "@/components/panel/ComplaintForm";
import { CloneRequestAsDraftControl } from "@/components/panel/my-requests/CloneRequestAsDraftControl";
import { ExtendRequestControl } from "@/components/panel/my-requests/ExtendRequestControl";
import { ConcludedProcessPanel } from "@/components/panel/my-requests/ConcludedProcessPanel";
import { IncomingOffersTransitionCard } from "@/components/panel/my-requests/IncomingOffersTransitionCard";
import { UrgentBroadcastBanner } from "@/components/panel/UrgentBroadcastBanner";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { PlanetCover } from "@/components/visuals/PlanetCover";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";
import { displayRequestFieldValue } from "@/lib/field-display";
import { buildIncomingRequestWorkspacePath } from "@/lib/offer/incoming-offer-inbox";
import {
  offerNegotiationListInclude,
  toOfferNegotiationDtos,
} from "@/lib/offer/offer-negotiation";
import { buildConcludedProcessHistory } from "@/lib/panel/concluded-process-history";
import { MY_REQUEST_CONCLUDED_STATUSES } from "@/lib/panel/my-requests-surface";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";
import { listRequestMediaForDisplay } from "@/server/request/request-media-service";
import { RequestMediaManager } from "@/components/request/RequestMediaManager";
import { REQUEST_MEDIA_WRITABLE_STATUSES } from "@/lib/request/request-media";
import { canCloneRequestAsDraft } from "@/server/request/clone-request-as-draft";
import { canEditRequestStatus } from "@/server/request/update-request";
import { canDeleteRequestStatus } from "@/server/request/delete-request";
import { requestExtensionState, requestPublicationState } from "@/server/request/public-visibility";

import { RequestDetailMenu } from "./RequestDetailMenu";
import "./request-detail.css";

const statusLabels: Record<string, string> = {
  DRAFT: "Taslak",
  PENDING_REVIEW: "İncelemede",
  PUBLISHED: "Yayınlandı",
  RECEIVING_OFFERS: "Teklif alıyor",
  OFFER_SELECTED: "Teklif seçildi",
  IN_PROGRESS: "Devam ediyor",
  COMPLETED: "Tamamlandı",
  CANCELLED: "İptal edildi",
  EXPIRED: "Süresi doldu",
};

export default async function RequestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ "acil-yayin"?: string; recovery?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const urgentBroadcastMode =
    query["acil-yayin"] === "1"
      ? "ask"
      : query["acil-yayin"] === "gonderildi"
        ? "sent"
        : null;

  const request = await prisma.request.findFirst({
    where: {
      id,
      createdById: user.id,
      deletedAt: null,
    },
    include: {
      category: { select: { name: true, slug: true, isActive: true } },
      fieldValues: {
        orderBy: { field: { sortOrder: "asc" } },
        include: { field: true },
      },
      offers: {
        orderBy: { createdAt: "desc" },
        include: {
          company: { select: { id: true, name: true, isVerified: true } },
          submittedBy: { select: { id: true, name: true } },
          conversation: { select: { id: true, createdAt: true } },
          media: {
            orderBy: { sortOrder: "asc" },
            select: { id: true },
          },
          negotiations: offerNegotiationListInclude,
        },
      },
      dealOutcomes: {
        select: {
          status: true,
          agreedPrice: true,
          currency: true,
          completedAt: true,
          buyerConfirmedAt: true,
          supplierConfirmedAt: true,
          conversationId: true,
          reviews: {
            select: {
              id: true,
              reviewerSide: true,
              createdAt: true,
            },
          },
        },
      },
      _count: { select: { matches: true } },
    },
  });

  if (!request) notFound();

  /* Sahibin kendi talebi: örnek görseller ve talep fotosu burada yönetilir. */
  const requestMedia = await listRequestMediaForDisplay(request.id);

  const now = new Date();
  const publication = requestPublicationState(request, now);
  const extension = requestExtensionState(request, now);
  const effectiveStatus = publication.status;
  const editable = canEditRequestStatus(effectiveStatus);
  const deletable = canDeleteRequestStatus(effectiveStatus);
  const reorder = effectiveStatus === "COMPLETED" ? await loadReorderSettings({
    userId: user.id, companyId: (await getCompanyContextOptions()).companyId ?? null,
  }, request.id) : null;
  const cloneable = !reorder && canCloneRequestAsDraft(effectiveStatus);
  const concluded = MY_REQUEST_CONCLUDED_STATUSES.has(effectiveStatus) || effectiveStatus === "EXPIRED";
  const processHistory = concluded
    ? buildConcludedProcessHistory({
        status: request.status,
        createdAt: request.createdAt,
        publishedAt: request.publishedAt,
        completedAt: request.completedAt,
        cancelledAt: request.cancelledAt,
        offers: request.offers.map((offer) => ({
          id: offer.id,
          status: offer.status,
          amount: Number(offer.amount),
          currency: offer.currency,
          createdAt: offer.createdAt,
          submittedAt: offer.submittedAt,
          acceptedAt: offer.acceptedAt,
          companyName: offer.company?.name ?? null,
          submittedByName: offer.submittedBy.name,
          mediaIds: offer.media.map((item) => item.id),
          conversationId: offer.conversation?.id ?? null,
          conversationCreatedAt: offer.conversation?.createdAt ?? null,
          negotiations: toOfferNegotiationDtos(offer.negotiations),
        })),
        dealOutcomes: request.dealOutcomes.map((deal) => ({
          status: deal.status,
          agreedPrice:
            deal.agreedPrice != null ? Number(deal.agreedPrice) : null,
          currency: deal.currency,
          completedAt: deal.completedAt,
          buyerConfirmedAt: deal.buyerConfirmedAt,
          supplierConfirmedAt: deal.supplierConfirmedAt,
          conversationId: deal.conversationId,
          reviews: deal.reviews,
        })),
      })
    : null;
  const matchedCompanyCount = request._count.matches;
  const categorySlug = request.category.slug;
  const reviewRejected = request.status === "PENDING_REVIEW" && Boolean(request.moderationHiddenById);
  const statusLabel = reviewRejected ? "Yayınlanmadı" : publication.label ?? statusLabels[effectiveStatus] ?? effectiveStatus;
  const offerCount = request.offers.length;
  const published = publication.isPublished;
  const stockCounts = published ? await stockSummary(request.id,user.id).catch(()=>null) : null;
  const lowReach = published && !request.isFeatured && !offerCount && request.publishedAt &&
    now.getTime() - request.publishedAt.getTime() >= 48*3600000;
  const incomingOffersHref = buildIncomingRequestWorkspacePath({
    requestId: request.id,
  });

  const cover = resolvePlanetCover({ city: request.city, district: request.district });
  const canManageMedia = REQUEST_MEDIA_WRITABLE_STATUSES.includes(request.status);
  const hasMedia = canManageMedia || requestMedia.length > 0;
  const remaining = published && publication.expiresAt ? timeLeft(publication.expiresAt, now) : null;
  const location = request.city?.includes("/") || request.city === request.district
    ? request.city
    : [request.district, request.city].filter(Boolean).join(", ");
  const { budgetMin, budgetMax, currency } = request;
  const budget = budgetMin && budgetMax && !budgetMin.equals(budgetMax)
    ? `${money(budgetMin, currency)} – ${money(budgetMax, currency)}`
    : budgetMax || budgetMin ? money((budgetMax ?? budgetMin)!, currency) : "Belirtilmedi";
  const budgetLabel = !budgetMin && budgetMax ? "Bütçe üst sınırı" : !budgetMax && budgetMin ? "Bütçe alt sınırı" : "Bütçe";
  const showExtension = extension.canExtend && extension.expiresAt && extension.nextExpiresAt;

  return (
    <article className="owner-request" data-testid="owner-request-detail">
      <header className="owner-request-nav">
        <Link href="/panel/taleplerim">
          <ArrowLeft size={18} strokeWidth={1.6} aria-hidden /> Taleplerim
        </Link>
        <RequestDetailMenu hasMedia={hasMedia}>
          {deletable && <DeleteRequestButton requestId={request.id} variant="header" />}
        </RequestDetailMenu>
      </header>

      {request.status === "PENDING_REVIEW" && (
        <div role="status" className="owner-request-review" data-rejected={reviewRejected}>
          <p>{reviewRejected ? "Talebiniz inceleme sonucunda yayınlanmadı." : "Talebiniz yayın öncesi inceleniyor."}</p>
          <p>{reviewRejected
            ? request.moderationReason ?? "Kararın ayrıntılarını bildirimlerinizden inceleyebilirsiniz."
            : "Sonuçlandığında size bildirim göndereceğiz. Talebiniz şu anda tedarikçilere görünmüyor."}</p>
        </div>
      )}

      <div className="owner-request-grid">
        <div className="owner-request-cover">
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
        <div className="owner-request-summary">
          <div className="owner-request-state" data-regular={Boolean(remaining && !request.isUrgent)}>
            {statusLabel}{request.isUrgent && " · Acil"}
          </div>
          <h1>{request.title}</h1>
          {(location || remaining) && (
            <p className="owner-request-location">
              {location && <span><MapPin size={17} aria-hidden />{location}</span>}
              {remaining && <span className="owner-request-when">{remaining} kaldı</span>}
            </p>
          )}
          <dl className="owner-request-numbers">
            <div>
              <dt>{budgetLabel}</dt>
              <dd>{budget}</dd>
            </div>
            {remaining && publication.expiresAt && (
              <div className="owner-request-duration">
                <dt>Kalan süre</dt>
                <dd><time dateTime={publication.expiresAt.toISOString()} title={formatExpiry(publication.expiresAt)}>{remaining}</time></dd>
              </div>
            )}
          </dl>
          <div className="owner-request-actions">
            {concluded ? (
              <>
                <a className="trade-primary" href="#surec">Süreci görüntüle</a>
                <Link className="trade-secondary" href={incomingOffersHref}>Gelen teklifler ({offerCount})</Link>
              </>
            ) : (
              <IncomingOffersTransitionCard requestId={request.id} offerCount={offerCount} />
            )}
            <div className="owner-request-controls">
              {editable && (
                <Link href={`/panel/taleplerim/${request.id}/duzenle`}>Talebimi düzelt</Link>
              )}
              {showExtension && <ExtendRequestControl requestId={request.id} expired={effectiveStatus === "EXPIRED"} />}
              {cloneable && <CloneRequestAsDraftControl requestId={request.id} variant="header" />}
            </div>
          </div>
        </div>
      </div>

      {urgentBroadcastMode && <UrgentBroadcastBanner requestId={request.id} mode={urgentBroadcastMode} />}

      <div className="owner-request-grid owner-request-information">
        <section className="owner-request-description">
          <h2>Talep açıklaması</h2>
          <p className="owner-request-category">{request.category.name}</p>
          <p className="owner-request-body">{request.professionalDescription || request.description}</p>
          <p className="owner-request-origin">
            <span>{request.publishedAt ? "Yayın tarihi" : "Oluşturma tarihi"} · {formatDate(request.publishedAt ?? request.createdAt)}</span>
            <span>{matchedCompanyCount} firmaya iletildi</span>
          </p>
        </section>
        {request.fieldValues.length > 0 && (
          <section className="owner-request-details">
            <h2>{categorySlug === "services" ? "Hizmet özellikleri" : "Ürün özellikleri"}</h2>
            <dl>
              {request.fieldValues.map((value) => (
                <div key={value.id}>
                  <dt>{value.field.label}</dt>
                  <dd>{displayRequestFieldValue({ ...value, categoryId: categorySlug })}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>

      {showExtension && extension.expiresAt && extension.nextExpiresAt && (
        <p className="owner-request-expiry">
          {effectiveStatus === "EXPIRED"
            ? `Yayın süreniz doldu. Yeniden yayımlarsanız talebiniz ${formatExpiry(extension.nextExpiresAt)} tarihine kadar açık kalır.`
            : `Yayın bitişi ${formatExpiry(extension.expiresAt)}. Uzatırsanız yeni bitiş tarihi ${formatExpiry(extension.nextExpiresAt)} olur.`}
        </p>
      )}

      <div className="owner-request-tools">
        {processHistory && <ConcludedProcessPanel model={processHistory} />}
        {reorder && <BuyerReorder data={reorder} key={request.id} />}
        {published && <RequoteInvitations userId={user.id} requestId={request.id} />}
        {(published || request.status === "DRAFT") && (
          <PreviousPurchase userId={user.id} requestId={request.id}
            offers={published ? request.offers : undefined} offersHref={incomingOffersHref} />
        )}
        {published && <BuyerRecovery requestId={request.id} userId={user.id} result={query.recovery} />}
        {stockCounts
          ? <StockPreview key={stockCounts.freeAt} {...stockCounts} requestId={request.id} offersHref={incomingOffersHref} />
          : lowReach && !urgentBroadcastMode ? <QuietHint kind="boost" /> : null}
        {hasMedia && (
          <div id="talep-gorselleri" tabIndex={-1}>
            <RequestMediaManager requestId={request.id} initial={requestMedia} editable={canManageMedia} />
          </div>
        )}
        <div id="talep-sorun" tabIndex={-1}>
          <ComplaintForm subjectType="REQUEST" subjectId={request.id} />
        </div>
      </div>
    </article>
  );
}

function money(value: { toString(): string }, currency: string) {
  const amount = Number(value).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return `${amount} ${currency === "TRY" ? "TL" : currency}`;
}

function timeLeft(expiresAt: Date, now: Date) {
  const ms = expiresAt.getTime() - now.getTime();
  if (ms < 3_600_000) return `${Math.ceil(ms / 60_000)} dk`;
  if (ms < 86_400_000) return `${Math.ceil(ms / 3_600_000)} saat`;
  return `${Math.ceil(ms / 86_400_000)} gün`;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul",
  }).format(date);
}

function formatExpiry(value: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul",
  }).format(value) + " (TSİ)";
}
