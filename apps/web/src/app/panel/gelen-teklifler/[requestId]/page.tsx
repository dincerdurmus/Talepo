import "@/components/panel/offer-compare.css";
import { costComparisonWarning } from "@/lib/offer/offer-cost";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { IncomingOfferWorkspace } from "@/components/panel/IncomingOfferWorkspace";
import { compareOffersByCompleteness } from "@/lib/offer/offer-completeness";
import {
  buildIncomingOffersInboxPath,
  buildIncomingRequestWorkspacePath,
  classifyIncomingOfferInbox,
  isBuyerActionableIncomingOffer,
  parseIncomingOfferInboxDurum,
  resolveIncomingOfferInboxFilter,
} from "@/lib/offer/incoming-offer-inbox";
import {
  mapIncomingOfferCardData,
  mapIncomingRequestSummary,
} from "@/lib/offer/incoming-offer-mapper";
import { resolveIncomingWorkspaceView, parseOfferArchiveView } from "@/lib/offer/offer-archive";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";
import {
  loadBuyerIncomingOffers,
} from "@/server/offer/load-buyer-incoming-offers";
import {
  loadProviderTrustSummaries,
  trustForOfferProvider,
} from "@/server/offer/trust-summary";

export default async function IncomingOfferRequestWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<{ teklif?: string; tur?: string; durum?: string; gorunum?: string; karsilastir?: string }>;
}) {
  const user = await requireUser();
  const { requestId } = await params;
  const { teklif, tur, durum, gorunum, karsilastir } = await searchParams;
  const compare = karsilastir === "1" && !teklif;
  const archiveView = parseOfferArchiveView(gorunum) === "archive";
  const highlightOfferId = teklif?.trim() || null;
  const highlightNegotiationId = tur?.trim() || null;
  const parsedDurum = parseIncomingOfferInboxDurum(durum);

  const request = await prisma.request.findFirst({
    where: {
      id: requestId,
      createdById: user.id,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (!request) notFound();

  const { offers: allOffers, archivedOfferIds, unreadOfferIds } =
    await loadBuyerIncomingOffers(user.id);

  const requestOffers = allOffers.filter((row) => row.request.id === requestId);
  const resolvedView = resolveIncomingWorkspaceView(
    requestOffers, archivedOfferIds, archiveView ? "archive" : "active", highlightOfferId,
  );
  if (!resolvedView) {
    if (highlightOfferId) notFound();
    return (
      <section className="rounded-2xl border border-teal-900/10 bg-white px-6 py-8">
        <h1 className="text-xl font-[390]">Bu talep için görüntülenebilecek teklif yok</h1>
        <p className="mt-2 text-sm text-[#4b635f]">Yeni teklifler geldiğinde burada listelenecek.</p>
        <div className="mt-5 flex flex-wrap gap-5 text-sm font-[425] text-teal-800">
          <Link href={`/panel/taleplerim/${request.id}`}>Talebime dön</Link>
          <Link href="/panel/gelen-teklifler">Tüm gelen teklifler</Link>
        </div>
      </section>
    );
  }
  const { visibleOffers, selected: highlightOffer } = resolvedView;
  const resolvedFilter = resolveIncomingOfferInboxFilter({
    requested: parsedDurum.filter,
    explicit: parsedDurum.explicit,
    highlightBucket: highlightOffer
      ? classifyIncomingOfferInbox(highlightOffer)
      : null,
  });
  const archiveChanged = resolvedView.archived !== archiveView;
  let implicitFilterHref: string | undefined;
  if (archiveChanged || resolvedFilter.redirect) {
    const href = buildIncomingRequestWorkspacePath({
      requestId,
      filter: resolvedFilter.filter,
      teklif: highlightOfferId,
      tur: highlightNegotiationId,
      archiveView: resolvedView.archived,
      compare,
    });
    if (archiveChanged || archiveView || parsedDurum.explicit) redirect(href);
    // A notification may omit the filter. Its authorized offer is already loaded.
    implicitFilterHref = href;
  }

  const activeFilter = archiveView ? "all" : resolvedFilter.filter;
  const inboxBackHref = buildIncomingOffersInboxPath({
    filter: activeFilter,
    archiveView,
  });

  const requestSummary = mapIncomingRequestSummary(visibleOffers[0]!.request);
  const trustSummaries = await loadProviderTrustSummaries({
    personalUserIds: visibleOffers
      .filter((offer) => !offer.company)
      .map((offer) => offer.submittedBy.id),
    companyIds: visibleOffers
      .map((offer) => offer.company?.id)
      .filter((id): id is string => Boolean(id)),
  });

  const pending = visibleOffers.filter((offer) =>
    ["SUBMITTED", "VIEWED"].includes(offer.status),
  );
  const others = visibleOffers.filter(
    (offer) => !["SUBMITTED", "VIEWED"].includes(offer.status),
  );

  const rankedPending = compareOffersByCompleteness(
    pending.map((offer) => ({
      ...offer,
      companyVerified: Boolean(offer.company?.isVerified),
    })),
    !costComparisonWarning(pending.map(mapIncomingOfferCardData), requestSummary.quantityLabel),
  );

  const workspaceOffers = [
    ...rankedPending.map((offer, index) => ({
      offer,
      rank: pending.length >= 2 ? index + 1 : undefined,
      actionable: true as const,
    })),
    ...others.map((offer) => ({
      offer,
      rank: undefined as number | undefined,
      actionable: false as const,
    })),
  ].map(({ offer, rank, actionable }) => ({
    card: mapIncomingOfferCardData(offer),
    trust: trustForOfferProvider(trustSummaries, offer),
    completeness: rankedPending.find((row) => row.id === offer.id)?.completeness,
    rank,
    actionable,
  }));

  const unreadList = [...unreadOfferIds];
  const archivedList = [...archivedOfferIds];

  return (
    <IncomingOfferWorkspace
      request={requestSummary}
      offers={workspaceOffers}
      key={`${requestId}:${archiveView}:${compare}:${highlightOfferId ?? "list"}`}
      initialOfferId={highlightOfferId}
      implicitFilterHref={implicitFilterHref}
      initialCompareOpen={compare && pending.length >= 2}
      filter={activeFilter}
      highlightNegotiationId={highlightNegotiationId}
      inboxBackHref={inboxBackHref}
      archiveView={archiveView}
      unreadOfferIds={unreadList}
      archivedOfferIds={archivedList}
      requestStats={{
        totalOffers: visibleOffers.length,
        unreadCount: visibleOffers.filter((row) => unreadOfferIds.has(row.id))
          .length,
        actionRequiredCount: visibleOffers.filter(isBuyerActionableIncomingOffer)
          .length,
      }}
    />
  );
}
