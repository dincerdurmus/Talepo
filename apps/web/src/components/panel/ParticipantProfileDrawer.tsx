"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, CheckCircle2, MapPin, MessageSquare, UserRound, X } from "lucide-react";

import {
  ProfileTrustDrawerFollowUp,
  ProfileTrustHeroMetrics,
  ProfileTrustPublicSections,
} from "@/components/panel/profile/ProfileTrustSurface";
import type { PublicProfileDto } from "@/lib/profile/public-profile";
import { ProviderHistoryDetails } from "@/components/panel/ProviderHistoryDetails";

import styles from "./ParticipantProfile.module.css";

type ParticipantProfileDrawerProps = {
  open: boolean;
  profile: PublicProfileDto | null;
  conversationId: string;
  loading?: boolean;
  error?: string | null;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
};

function profileTitle(profile: PublicProfileDto) {
  return profile.kind === "company" ? "Firma profili" : "Kişisel profil";
}

function PublicIdentity({
  profile,
  children,
}: {
  profile: PublicProfileDto;
  children?: React.ReactNode;
}) {
  const initials = profile.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr-TR") ?? "")
    .join("");

  return (
    <div className={styles.signalHeroSurface}>
      <div className={styles.identity}>
        <div className={styles.avatar} aria-hidden>
          {profile.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" />
          ) : initials || "?"}
        </div>
        <div>
          <h2>{profile.displayName}</h2>
          {profile.locationLabel && (
            <p><MapPin size={15} aria-hidden /> {profile.locationLabel}</p>
          )}
        </div>
      </div>
      <ProfileTrustHeroMetrics trust={profile.trust} />
      {children}
    </div>
  );
}

function ProfileDetails({ profile, compact = false }: {
  profile: PublicProfileDto;
  compact?: boolean;
}) {
  const [bioExpanded, setBioExpanded] = useState(false);
  const bio = profile.biography?.trim() ?? "";
  return (
    <div className={styles.details}>
      <section>
        <h3>Profil bilgileri</h3>
        <ul className={styles.facts}>
          {profile.kind === "company" && profile.representativeName && (
            <li><UserRound size={17} aria-hidden />Temsilci · {profile.representativeName}</li>
          )}
          <li><CalendarDays size={17} aria-hidden />Üyelik başlangıcı · {profile.memberSinceLabel}</li>
          {profile.verifiedIndicators.map((item) => (
            <li key={item}><CheckCircle2 size={17} aria-hidden />{item}</li>
          ))}
        </ul>
      </section>
      {bio && (
        <section>
          <h3>Hakkında</h3>
          <p>{bio.length > 280 && !bioExpanded ? `${bio.slice(0, 280).trim()}…` : bio}</p>
          {bio.length > 280 && (
            <button
              type="button"
              aria-expanded={bioExpanded}
              onClick={() => setBioExpanded((value) => !value)}
            >
              {bioExpanded ? "Daha az göster" : "Devamını oku"}
            </button>
          )}
        </section>
      )}
      {profile.expertiseCategories.length > 0 && (
        <section>
          <h3>Uzmanlık alanları</h3>
          <ul className={styles.expertise}>
            {profile.expertiseCategories.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      )}
      <ProviderHistoryDetails history={profile.providerHistory} />
      {compact ? (
        <ProfileTrustDrawerFollowUp trust={profile.trust} />
      ) : (
        <ProfileTrustPublicSections profile={profile} />
      )}
    </div>
  );
}

function DrawerSkeleton() {
  return (
    <div
      className="mt-5 space-y-4 motion-reduce:animate-none"
      aria-busy="true"
      aria-label="Profil yükleniyor"
    >
      <div className="flex gap-4">
        <div className="h-16 w-16 shrink-0 rounded-full bg-gradient-to-r from-teal-950/[0.06] via-teal-950/[0.1] to-teal-950/[0.06] bg-[length:200%_100%] motion-safe:animate-[signalShimmer_1.4s_ease-in-out_infinite]" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="h-5 w-36 rounded bg-teal-950/[0.08]" />
          <div className="h-3 w-24 rounded bg-teal-950/[0.05]" />
          <div className="h-3 w-28 rounded bg-teal-950/[0.05]" />
        </div>
      </div>
      <div className="h-16 rounded-xl bg-teal-950/[0.04]" />
      <div className="h-24 rounded-xl bg-teal-950/[0.04]" />
    </div>
  );
}

export function ParticipantProfileDrawer({
  open,
  profile,
  conversationId,
  loading = false,
  error = null,
  onClose,
  triggerRef,
}: ParticipantProfileDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const trigger = triggerRef?.current;
    closeRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = [
          ...panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], summary, input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((node) => !node.hasAttribute("disabled"));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (trigger?.isConnected) {
        trigger.focus();
      } else {
        previous?.focus?.();
      }
    };
  }, [onClose, open, triggerRef]);

  if (!open) return null;

  return (
    <div className={styles.overlay}>
      <button
        type="button"
        aria-label="Profil panelini kapat"
        tabIndex={-1}
        className="absolute inset-0"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Katılımcı profili"
        className={styles.drawer}
      >
        <div className={styles.drawerTitle}>
          <p>{profile && !loading && !error ? profileTitle(profile) : "Profil"}</p>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Kapat">
            <X size={20} aria-hidden />
          </button>
        </div>
        {loading ? (
          <DrawerSkeleton />
        ) : error ? (
          <p className="mt-8 text-sm text-rose-700" role="alert">{error}</p>
        ) : profile ? (
          <>
            <PublicIdentity profile={profile}>
              <Link
                href={profile.kind === "company"
                  ? `/panel/firma-profil/${profile.id}?conversation=${conversationId}`
                  : `/panel/profil/${profile.id}?conversation=${conversationId}`}
                className={styles.action}
              >
                Tam profili görüntüle <ArrowUpRight size={18} aria-hidden />
              </Link>
            </PublicIdentity>
            <ProfileDetails profile={profile} compact />
          </>
        ) : null}
      </div>
    </div>
  );
}

export function PublicProfileCard({
  profile,
  conversationBackHref,
  backLabel = "Mesajlaşmaya dön",
  previewMode = false,
}: {
  profile: PublicProfileDto;
  conversationBackHref?: string;
  backLabel?: string;
  previewMode?: boolean;
}) {
  return (
    <div className={previewMode ? styles.preview : styles.page}>
      {previewMode ? <p className="sr-only">{profileTitle(profile)}</p> : <h1>{profileTitle(profile)}</h1>}
      <div>
        <PublicIdentity profile={profile}>
          {!previewMode && conversationBackHref && (
            <Link href={conversationBackHref} className={styles.action}>
              <MessageSquare className="lg:hidden" size={18} aria-hidden />
              {backLabel}
            </Link>
          )}
        </PublicIdentity>
        {!previewMode && conversationBackHref && (
          <p className={styles.privacy}>Doğrudan telefon veya e-posta paylaşımı yapılmaz.</p>
        )}
      </div>
      <ProfileDetails profile={profile} />
    </div>
  );
}
