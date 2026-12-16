"use client";

import { ArrowUpRight, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import type { AccountAuthMethod } from "@/lib/auth/account-auth-method";
import { formatAverageRating, formatReviewCount } from "@/lib/offer/deal-review";
import type { PublicUserProfileDto } from "@/lib/profile/public-profile";
import { trustMetricSlotsForSurface, type ProfileTrustAuthority } from "@/lib/profile/trust-surface";
import { ProfileCompletionRing, type SignalTabId } from "./ProfileSignal";
import { PublicProfilePreviewPanel } from "./PublicProfilePreviewPanel";

type Section = SignalTabId | "kategoriler";

export function ProfileIdentityHero({
  name,
  image,
  initials,
  accountTypeLabel,
  planLabel,
  expired,
  quotaLabel,
  locationLabel,
  memberSinceLabel,
  completionPercent,
  trustAuthority,
  publicPreview,
  authMethod,
  personal,
  openSection,
}: {
  name: string;
  image: string | null;
  initials: string;
  accountTypeLabel: string;
  planLabel: string;
  expired: boolean;
  quotaLabel: string;
  locationLabel: string | null;
  memberSinceLabel: string;
  completionPercent: number;
  trustAuthority: ProfileTrustAuthority;
  publicPreview: PublicUserProfileDto;
  authMethod: AccountAuthMethod;
  personal: boolean;
  openSection: (section: Section) => void;
}) {
  const preview = useRef<HTMLDialogElement>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const heroSlots = trustMetricSlotsForSurface("hero", trustAuthority);
  const rating = trustAuthority.reviewCount > 0 ? formatAverageRating(trustAuthority.averageRating) : null;
  const quota = quotaLabel === "Sınırsız" ? "Sınırsız teklif" : `${quotaLabel} teklif hakkı kaldı`;
  const plan = expired ? "Plan süresi doldu" : `${planLabel} plan · ${quota}`;
  const reviewLabel = trustAuthority.reviewCount ? formatReviewCount(trustAuthority.reviewCount) : "Henüz değerlendirme yok";

  return (
    <div className="tp-profile-summary">
      <h1>Profilim</h1>
      <div className="tp-profile-identity">
        <div className="tp-profile-person">
          <ProfileCompletionRing percent={completionPercent} size={116} tone="dark">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <span>{initials}</span>
            )}
          </ProfileCompletionRing>
          <div>
            <h2>{name}</h2>
            <p>{locationLabel || accountTypeLabel}</p>
            <p className="tp-profile-since">Üyelik başlangıcı · {memberSinceLabel}</p>
          </div>
        </div>
        <dl aria-label="Güven özeti">
          <div data-trust-metric={heroSlots.has("ratingSummary") ? "ratingSummary" : undefined}>
            <dt>Puan</dt>
            <dd aria-label={rating ?? undefined}>{rating?.replace(" / 5", "") ?? "—"}</dd>
          </div>
          <div>
            <dt>Değerlendirme</dt>
            <dd>{trustAuthority.reviewCount}</dd>
          </div>
          <div
            data-trust-metric={heroSlots.has("completedTransactions") ? "completedTransactions" : undefined}
            data-trust-value={trustAuthority.completedTransactions}
          >
            <dt>Tamamlanan işlem</dt>
            <dd>{trustAuthority.completedTransactions}</dd>
          </div>
        </dl>
        <button
          type="button"
          className="tp-profile-open"
          aria-haspopup="dialog"
          onClick={() => { setPreviewOpen(true); preview.current?.showModal(); }}
        >
          Profili önizle <ArrowUpRight size={17} aria-hidden />
        </button>
      </div>
      <div className="tp-profile-overview">
        <div className="tp-profile-description">
          <h2>Profil bilgileri</h2>
          <button type="button" onClick={() => openSection("profil")}>Düzenle</button>
          <p>{publicPreview.biography?.trim() || "Kendinizi ve sunduğunuz hizmetleri tanıtın."}</p>
          <label>
            <span>Profil tamamlanma oranı</span> <span>%{completionPercent}</span>
            <progress aria-label="Profil tamamlanma oranı" value={completionPercent} max={100} />
          </label>
        </div>
        <nav className="tp-profile-menu" aria-label="Profil ayarları">
          <MenuRow title="Profil bilgileri" hint="Ad, konum ve tanıtım" onSelect={() => openSection("profil")} />
          {personal ? (
            <MenuRow title="Hizmet kategorileri" hint="Hizmet verdiğiniz alanları seçin" onSelect={() => openSection("kategoriler")} />
          ) : (
            <Link href="/panel/firma">
              <span>Firma profili<small>Firma bilgileri ve hizmet kategorileri</small></span>
              <ChevronRight aria-hidden size={18} />
            </Link>
          )}
          <MenuRow title="Güven ve puan" hint={reviewLabel} onSelect={() => openSection("guven")} />
          <MenuRow title="Giriş ve güvenlik" hint={authMethod.primaryLabel} onSelect={() => openSection("giris")} />
          <MenuRow title="Hesap ve üyelik" hint={plan} onSelect={() => openSection("hesap")} />
        </nav>
      </div>
      <dialog
        aria-labelledby="tp-profile-preview-title"
        className="tp-profile-preview"
        ref={preview}
        onClose={() => setPreviewOpen(false)}
        onClick={(e) => { if (e.target === e.currentTarget) preview.current?.close(); }}
      >
        <div>
          <div className="tp-profile-preview-top">
            <h2 id="tp-profile-preview-title">Profil önizlemesi</h2>
            <button type="button" aria-label="Kapat" onClick={() => preview.current?.close()}>
              <X size={20} aria-hidden />
            </button>
          </div>
          {previewOpen && <PublicProfilePreviewPanel profile={publicPreview} embedded />}
        </div>
      </dialog>
    </div>
  );
}

function MenuRow({ title, hint, onSelect }: { title: string; hint: string; onSelect: () => void }) {
  return (
    <button type="button" onClick={onSelect}>
      <span>{title}<small>{hint}</small></span>
      <ChevronRight size={18} aria-hidden />
    </button>
  );
}
