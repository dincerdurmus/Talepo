"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

import { ConversationCategoryArt } from "@/components/panel/ConversationCategoryArt";
import { ConversationMessageList } from "@/components/panel/ConversationMessageList";
import { ConversationProcessRail } from "@/components/panel/ConversationProcessRail";
import { DealOutcomePanel } from "@/components/panel/DealOutcomePanel";
import { DealCancellation } from "@/components/panel/DealCancellation";
import type { CancellationProposal } from "@/lib/offer/deal-cancellation";
import { CloneRequestAsDraftControl } from "@/components/panel/my-requests/CloneRequestAsDraftControl";
import { DealReviewPanel } from "@/components/panel/DealReviewPanel";
import { MessageComposer } from "@/components/panel/MessageComposer";
import { ParticipantProfileDrawer } from "@/components/panel/ParticipantProfileDrawer";
import { TrustSummaryBadge } from "@/components/panel/TrustSummaryBadge";
import type { MessageRow } from "@/lib/message/attachment-group";
import type { ConversationProcessStep } from "@/lib/message/conversation-process";
import type { DealReviewDto, TrustSummary } from "@/lib/offer/deal-review";
import type { PublicProfileDto } from "@/lib/profile/public-profile";

type ConversationShellProps = {
  conversationId: string;
  viewerUserId: string;
  counterpartLabel: string;
  counterpartUserId: string;
  requestTitle: string;
  requestId: string;
  closed: boolean;
  cancellation: CancellationProposal | null;
  requestCity: string | null;
  requestHref: string | null;
  offerHref: string | null;
  coverImageUrl?: string | null;
  categorySlug?: string | null;
  /** Sunucuda çizilen konum şeridi; istemci paketine gezegen verisi girmesin diye hazır gelir. */
  locationStrip?: ReactNode;
  offerAccepted: boolean;
  /** Kabulden önce soru-cevap açık mı (bekleyen teklif + Profesyonel tedarikçi). */
  preAcceptQuestions?: boolean;
  isSupplier: boolean;
  providerTrust: TrustSummary | null;
  messages: MessageRow[];
  processSteps: ConversationProcessStep[];
  amountLabel: string | null;
  dealOutcome: {
    id: string;
    status: string;
    confirmationLevel: string;
    agreedPrice: number | null;
    currency: string;
    buyerConfirmedAt: string | null;
    supplierConfirmedAt: string | null;
    completedAt: string | null;
  } | null;
  dealRole: "buyer" | "supplier" | null;
  dealCompleted: boolean;
  reviewState: {
    ownReview: DealReviewDto | null;
    oppositeReview: DealReviewDto | null;
    canCreateReview: boolean;
    windowExpired: boolean;
    reviewDeadlineLabel: string | null;
  };
};

export function ConversationShell({
  conversationId,
  viewerUserId,
  counterpartLabel,
  counterpartUserId,
  requestTitle,
  requestId,
  closed,
  cancellation,
  requestCity,
  requestHref,
  offerHref,
  coverImageUrl,
  categorySlug,
  locationStrip,
  offerAccepted,
  preAcceptQuestions = false,
  isSupplier,
  providerTrust,
  messages,
  processSteps,
  amountLabel,
  dealOutcome,
  dealRole,
  dealCompleted,
  reviewState,
}: ConversationShellProps) {
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState<PublicProfileDto | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const openProfile = useCallback(
    async (userId?: string) => {
      setProfileOpen(true);
      setProfileLoading(true);
      setProfileError(null);
      setProfile(null);

      try {
        const params = new URLSearchParams();
        if (userId) params.set("userId", userId);
        const response = await fetch(
          `/api/conversations/${conversationId}/participant-profile?${params}`,
        );
        const data = (await response.json()) as {
          profile?: PublicProfileDto;
          message?: string;
        };
        if (!response.ok || !data.profile) {
          setProfileError(data.message ?? "Profil yüklenemedi.");
          return;
        }
        setProfile(data.profile);
      } catch {
        setProfileError("Bağlantı hatası.");
      } finally {
        setProfileLoading(false);
      }
    },
    [conversationId],
  );

  const requestLabel = requestCity ? `${requestTitle} · ${requestCity}` : requestTitle;
  const identityMark = counterpartLabel.trim().charAt(0).toUpperCase() || "T";
  const feedRef = useRef<HTMLDivElement>(null);
  const lastMessageId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const node = feedRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [lastMessageId]);

  return (
    <div className="talepo-conversation">
      <header className="talepo-conversation-header">
        <h1 className="sr-only">{counterpartLabel} ile yazışma · {requestLabel}</h1>
        <ConversationCategoryArt
          coverImageUrl={coverImageUrl}
          categorySlug={categorySlug}
          className="talepo-conversation-header-art"
        />
        <div className="talepo-conversation-header-body">
          <Link
            href="/panel/mesajlar"
            className="talepo-conversation-header-back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Mesajlar
          </Link>
          <p className="talepo-conversation-header-status">
            {closed ? "Yazışma kapalı" : offerAccepted ? "Yazışma açık" : preAcceptQuestions ? "Soru-cevap açık" : "Salt okunur"}
          </p>
          <div className="talepo-conversation-header-identity">
            <span className="talepo-conversation-header-mark" aria-hidden>
              {identityMark}
            </span>
            <div className="talepo-conversation-header-copy">
              <div className="talepo-conversation-header-name">
                <button
                  ref={profileTriggerRef}
                  type="button"
                  onClick={() => void openProfile(counterpartUserId)}
                  className="talepo-conversation-header-person"
                  aria-label={`${counterpartLabel} profilini görüntüle`}
                >
                  {counterpartLabel}
                </button>
                {providerTrust ? (
                  <span className="talepo-conversation-header-trust">
                    <TrustSummaryBadge summary={providerTrust} />
                  </span>
                ) : null}
              </div>
              {requestHref ? (
                <Link href={requestHref} className="talepo-conversation-request">
                  {requestLabel}
                </Link>
              ) : (
                <span className="talepo-conversation-request">{requestLabel}</span>
              )}
            </div>
          </div>
        </div>
      </header>

      {amountLabel && <p className="mt-3 text-sm text-teal-950">
        {closed ? "Önceki anlaşma tutarı" : "Anlaşma tutarı"} · <strong>{amountLabel}</strong>
      </p>}
      {offerHref ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 text-sm">
          {!requestHref ? <span className="text-teal-950/70">Talep yayında değil</span> : null}
          <Link href={offerHref} className="ml-auto inline-flex min-h-11 items-center font-semibold text-teal-800 hover:underline">
            {isSupplier ? "Teklifimi görüntüle" : "Gelen teklifi görüntüle"}
          </Link>
        </div>
      ) : null}
      {locationStrip ? <div className="mt-3">{locationStrip}</div> : null}

      {processSteps.length > 0 ? (
        <details className="talepo-conversation-process--mobile">
          <summary>Süreç</summary>
          <ConversationProcessRail
            steps={processSteps}
            amountLabel={amountLabel}
            heading={false}
          />
        </details>
      ) : null}

      {!offerAccepted && preAcceptQuestions ? (
        <p className="talepo-activity-alert mt-3" role="status" data-testid="pre-accept-questions-notice">
          Teklif henüz kabul edilmedi. Burada yalnız soru-cevap yapılabilir:
          taraf başına en fazla 5 mesaj. Telefon, e-posta ve platform dışı
          iletişim bilgisi paylaşılamaz; fiyat için karşı teklif kullanın.
        </p>
      ) : null}
      {!offerAccepted && !preAcceptQuestions ? (
        <p className="talepo-activity-alert mt-3" role="status">
          Bu yazışma salt okunur. Fiyat pazarlığı karşı teklif turlarıyla
          yapılır; yeni mesaj ancak anlaşmadan sonra gönderilebilir.
        </p>
      ) : null}

      <div className="talepo-conversation-layout">
        <div className="talepo-conversation-main">
          <section className="talepo-conversation-thread">
            <div ref={feedRef} className="talepo-conversation-feed space-y-3">
              <ConversationMessageList
                messages={messages}
                viewerUserId={viewerUserId}
                onOpenProfile={(userId, displayName) => {
                  void openProfile(userId);
                  if (displayName) {
                    /* displayName used for aria only */
                  }
                }}
              />
            </div>

            {!closed && <MessageComposer
              conversationId={conversationId}
              canSend={offerAccepted || preAcceptQuestions}
              canSendImages={offerAccepted}
            />}
          </section>

          {dealOutcome && dealRole ? (
            <div className="talepo-conversation-lifecycle">
              {closed ? (
                <div className="mt-3 rounded-xl bg-slate-50 p-4 text-sm">
                  <p>{dealOutcome.status === "CANCELLED" ? "Anlaşma karşılıklı iptal edildi." : "Bu yazışma kapalı."} Geçmişi okuyabilirsiniz.</p>
                  {dealRole === "buyer" && dealOutcome.status === "CANCELLED" && <>
                    <p className="my-2">Yeni teklif almak için taslağı gözden geçirip yayımlayın. Talep ayrıntısından uygun eski firmaları tek tek davet edebilirsiniz. Eski teklifler kapalı kalır.</p>
                    <CloneRequestAsDraftControl requestId={requestId} variant="header" />
                  </>}
                </div>
              ) : !cancellation && <DealOutcomePanel
                key={dealOutcome.id + dealOutcome.confirmationLevel}
                compact
                dealOutcome={dealOutcome}
                role={dealRole}
              />}
              {!closed && dealOutcome.status === "PENDING" && (
                <DealCancellation key={cancellation?.id ?? "new"} proposal={cancellation} role={dealRole} dealId={dealOutcome.id} />
              )}
              {dealCompleted ? (
                <DealReviewPanel
                  key={dealOutcome.id}
                  compact
                  buyer={dealRole === "buyer"}
                  dealOutcomeId={dealOutcome.id}
                  existingReview={reviewState.ownReview}
                  oppositeReview={reviewState.oppositeReview}
                  canCreateReview={reviewState.canCreateReview}
                  windowExpired={reviewState.windowExpired}
                  reviewDeadlineLabel={reviewState.reviewDeadlineLabel}
                />
              ) : null}
            </div>
          ) : null}
        </div>

        {processSteps.length > 0 ? (
          <div className="talepo-conversation-process--desktop">
            <ConversationProcessRail
              steps={processSteps}
              amountLabel={amountLabel}
            />
          </div>
        ) : null}
      </div>

      <ParticipantProfileDrawer
        open={profileOpen}
        profile={profile}
        conversationId={conversationId}
        loading={profileLoading}
        error={profileError}
        onClose={() => setProfileOpen(false)}
        triggerRef={profileTriggerRef}
      />
    </div>
  );
}
