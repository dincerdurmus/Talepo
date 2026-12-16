"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown } from "lucide-react";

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
  receipt: ReactNode;
  now: number;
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
  receipt,
  now,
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
  const [processOpen, setProcessOpen] = useState(false);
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
  const identityMark = counterpartLabel.trim().charAt(0).toLocaleUpperCase("tr-TR") || "T";
  const showProfile = !isSupplier || offerAccepted;
  const profileLabel = isSupplier ? "Alıcı profili" : "Profili gör";
  const feedRef = useRef<HTMLDivElement>(null);
  // Okundu ve gönderim yenilemeleri çakışabilir. POST yanıtını, aynı kayıt
  // sunucu listesinden gelene dek koru. Yenileme hiçbir zaman mesaj göndermez.
  const router = useRouter();
  const [sent, setSent] = useState<MessageRow[]>([]);
  const remaining = useMemo(() => {
    if (!sent.length) return sent;
    const ids = new Set(messages.map((row) => row.id));
    return sent.filter((row) => !ids.has(row.id));
  }, [sent, messages]);
  if (remaining.length < sent.length) setSent(remaining);
  const visibleMessages = remaining.length ? [...messages, ...remaining] : messages;
  const lastMessageId = visibleMessages.at(-1)?.id;
  const unlistedId = remaining.at(-1)?.id;

  useEffect(() => {
    if (!unlistedId) return;
    const retry = window.setTimeout(() => router.refresh(), 2000);
    return () => window.clearTimeout(retry);
  }, [router, unlistedId]);

  useEffect(() => {
    const node = feedRef.current;
    if (!node) return;
    // Klavye veya panel boyu değişirse yalnızca en sondaki okuyucuyu takip et.
    let atEnd = true;
    const syncScroll = () => {
      if (!node.clientHeight) return;
      atEnd = node.scrollHeight - node.scrollTop - node.clientHeight <= 2;
      node.toggleAttribute("data-above", node.scrollTop > 1);
      node.toggleAttribute("data-below", !atEnd);
    };
    const followLatest = () => {
      if (atEnd) node.scrollTop = node.scrollHeight;
      syncScroll();
    };
    followLatest();
    const observer = new ResizeObserver(followLatest);
    observer.observe(node);
    node.addEventListener("scroll", syncScroll, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", syncScroll);
    };
  }, [lastMessageId]);

  const cover = locationStrip ?? (
    <div className="tm-cover-fallback">
      <ConversationCategoryArt coverImageUrl={coverImageUrl} categorySlug={categorySlug} />
      <span>{requestLabel}</span>
    </div>
  );

  return (
    <div className="tm-view" data-process={processOpen}>
      <section className="tm-chat" aria-label={`${counterpartLabel} ile yazışma`}>
        <header className="tm-head">
          <Link href="/panel/mesajlar" className="tm-back" aria-label="Mesajlara dön">
            <ArrowLeft size={21} />
          </Link>
          <span className="tm-avatar" aria-hidden>{identityMark}</span>
          <div className="tm-identity">
            {showProfile ? (
              <button
                ref={profileTriggerRef}
                type="button"
                onClick={() => void openProfile(counterpartUserId)}
                aria-label={`${counterpartLabel} profilini görüntüle`}
              >
                <span className="tm-ellipsis">{counterpartLabel}</span>
                <span className="tm-profile-link">{profileLabel} <ArrowUpRight size={16} /></span>
              </button>
            ) : <span>{counterpartLabel}</span>}
            {providerTrust && <TrustSummaryBadge summary={providerTrust} concise />}
          </div>
          <button
            type="button"
            className="tm-process-toggle"
            aria-expanded={processOpen}
            aria-controls="tm-details"
            onClick={() => setProcessOpen((visible) => !visible)}
          >
            <span>{amountLabel && <span>{amountLabel}</span>}
              <small>{processOpen ? "Sohbete dön" : cancellation ? "İptal isteği" : "Süreç"}</small>
            </span>
            <ChevronDown size={16} />
          </button>
        </header>

        <div className="tm-messages">
          {receipt}
          {closed ? (
            <p className="tm-hint" role="status">Yazışma kapalı · salt okunur</p>
          ) : !offerAccepted && preAcceptQuestions ? (
            <p className="tm-hint" role="status" data-testid="pre-accept-questions-notice">
              Teklif beklemede. Her taraf en fazla 5 soru veya yanıt yazabilir.
              İletişim bilgisi paylaşmayın. Fiyat için karşı teklif verin.
            </p>
          ) : !offerAccepted ? (
            <p className="tm-hint" role="status">
              Bu yazışma salt okunur. Fiyat için karşı teklif verin.
            </p>
          ) : null}
          <div ref={feedRef} className="tm-feed" role="log" aria-label="Sohbet geçmişi" tabIndex={0}>
            <ConversationMessageList
              now={now}
              messages={visibleMessages}
              viewerUserId={viewerUserId}
              onOpenProfile={showProfile ? openProfile : undefined}
            />
          </div>
          {!closed && <MessageComposer
            key={conversationId}
            conversationId={conversationId}
            onSent={(rows) => setSent((current) => [...current, ...rows])}
            canSend={offerAccepted || preAcceptQuestions}
            canSendImages={offerAccepted}
          />}
        </div>
      </section>

      <section className="tm-info" aria-label="Talep ve işlem bilgileri">
        {requestHref ? (
          <Link className="tm-cover-link" href={requestHref} prefetch={false} aria-label={`Talebi aç · ${requestLabel}`}>
            {cover}
          </Link>
        ) : <div className="tm-cover-link">{cover}</div>}
        <div className="tm-details" id="tm-details">
          {amountLabel && (
            <div className="tm-price">
              <small>{closed ? "Önceki anlaşma tutarı" : "Anlaşma tutarı"}</small>
              <div>{amountLabel}</div>
            </div>
          )}
          {!requestHref && <p className="tm-unlisted">Talep yayında değil</p>}
          {offerHref && (
            <Link className="tm-offer" prefetch={false} href={offerHref}>
              {isSupplier ? "Teklifimi görüntüle" : "Gelen teklifi görüntüle"} <ArrowUpRight size={16} />
            </Link>
          )}
          <ConversationProcessRail steps={processSteps} />
          {dealOutcome && dealRole ? (
            <div className="tm-lifecycle">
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
      </section>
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
