"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { QuotaInfo } from "@/lib/membership/types";

import type { AccountAuthMethod } from "@/lib/auth/account-auth-method";
import type { ProfileTrustAuthority } from "@/lib/profile/trust-surface";
import type { PublicUserProfileDto } from "@/lib/profile/public-profile";
import type { TrustSummaryWithComments } from "@/server/offer/trust-summary";
import type { RatingDistribution } from "@/server/profile/self-profile-trust";

import { CompanyCategoriesForm } from "@/components/panel/CompanyCategoriesForm";
import { ProfileEditor, type ProfileEditorValues } from "@/components/panel/ProfileEditor";
import { ProfileAccountPanel } from "./ProfileAccountPanel";
import { ProfileIdentityHero } from "./ProfileIdentityHero";
import { ProfileSecurityPanel } from "./ProfileSecurityPanel";
import { ProfileTrustPanel } from "./ProfileTrustPanel";
import {
  SignalTabPanels,
  SignalTabStrip,
  type SignalTabId,
} from "./ProfileSignal";

export function ProfilePageContent({
  trustAuthority,
  hero,
  editorInitial,
  publicPreview,
  personalTrust,
  companyTrust,
  buyerTrust,
  distributions,
  pendingBlindCount,
  authMethod,
  emailVerified,
  hasPhone,
  account,
  serviceAreas = null,
}: {
  trustAuthority: ProfileTrustAuthority;
  hero: {
    name: string;
    image: string | null;
    initials: string;
    accountTypeLabel: string;
    locationLabel: string | null;
    memberSinceLabel: string;
    completionPercent: number;
    avatarSourceNote: string | null;
  };
  editorInitial: ProfileEditorValues;
  publicPreview: PublicUserProfileDto;
  personalTrust: TrustSummaryWithComments;
  companyTrust: TrustSummaryWithComments | null;
  buyerTrust: TrustSummaryWithComments;
  distributions: {
    providerPersonal: RatingDistribution;
    providerCompany: RatingDistribution;
    buyer: RatingDistribution;
  };
  pendingBlindCount: number;
  authMethod: AccountAuthMethod;
  emailVerified: boolean;
  hasPhone: boolean;
  account: {
    email: string;
    phone: string | null;
    planLabel: string;
    isExpired: boolean;
    quotaLabel: string;
    quota: QuotaInfo;
  };
  /**
   * Firması olmayan hesabın hizmet kategorileri ve "Tanıtımdan öner" (kurucu,
   * 2026-12-03: "normal Pro olup firma olmayanlarda da çıksın"). Firma
   * çalışma alanında gelmez; firma kategorileri Firma ayarlarındadır.
   */
  serviceAreas?: { initialSlugs: string[]; aiEnabled: boolean } | null;
}) {
  const tab = useSearchParams().get("sekme");
  const activeTab: SignalTabId =
    tab === "giris" || tab === "guven" || tab === "hesap" ? tab : "profil";

  const categories = tab === "kategoriler" && !!serviceAreas;
  const showDetails = tab === activeTab || categories;

  function openSection(next: SignalTabId | "kategoriler" | null) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("sekme", next);
    else url.searchParams.delete("sekme");
    // Özetten açılan bölümün dönüşü tarayıcının geri hareketiyle aynı olmalı.
    const fromSummary = window.history.state?.talepoProfileSummary === true;
    if (!next && fromSummary) {
      window.history.back();
      return;
    }
    if (showDetails) {
      window.history.replaceState(fromSummary ? { talepoProfileSummary: true } : null, "", url);
    } else {
      window.history.pushState({ talepoProfileSummary: true }, "", url);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  return (
    <>
      {!showDetails && (
        <ProfileIdentityHero
          {...hero}
          trustAuthority={trustAuthority}
          publicPreview={publicPreview}
          planLabel={account.planLabel}
          expired={account.isExpired}
          quotaLabel={account.quotaLabel}
          authMethod={authMethod}
          personal={!!serviceAreas}
          openSection={openSection}
        />
      )}
      {/* Keep the forms mounted so changing sections does not discard a draft. */}
      <div className="tp-profile-details" hidden={!showDetails}>
        <button type="button" className="tp-profile-back" onClick={() => openSection(null)}>
          <ArrowLeft size={17} aria-hidden /> Profilime dön
        </button>
        <h1>{categories ? "Hizmet kategorileri" : activeTab === "hesap" ? "Hesap ve üyelik" : "Profilim"}</h1>
        <div hidden={categories}>
          <SignalTabStrip active={activeTab} onChange={openSection} />
        </div>
        <SignalTabPanels
          active={activeTab}
          sections={{
            profil: (
              <div className="tp-profile-editor">
                {!serviceAreas && (
                  <p>
                    Firma bilgilerinizi ve hizmet kategorilerinizi{" "}
                    <Link href="/panel/firma">firma profilinden</Link> düzenleyebilirsiniz.
                  </p>
                )}
                <div hidden={categories}>
                  {hero.avatarSourceNote && <p>{hero.avatarSourceNote}</p>}
                  <ProfileEditor initial={editorInitial} />
                </div>
                {serviceAreas ? (
                  <div hidden={!categories} className="tp-profile-categories">
                    <CompanyCategoriesForm
                      scope="personal"
                      initialSlugs={serviceAreas.initialSlugs}
                      aiEnabled={serviceAreas.aiEnabled}
                    />
                  </div>
                ) : null}
              </div>
            ),
            guven: (
              <ProfileTrustPanel
                trustAuthority={trustAuthority}
                personalTrust={personalTrust}
                companyTrust={companyTrust}
                buyerTrust={buyerTrust}
                distributions={distributions}
                pendingBlindCount={pendingBlindCount}
              />
            ),
            giris: (
              <ProfileSecurityPanel
                authMethod={authMethod}
                emailVerified={emailVerified}
                hasPhone={hasPhone}
              />
            ),
            hesap: (
              <ProfileAccountPanel
                {...account}
                accountTypeLabel={hero.accountTypeLabel}
              />
            ),
          }}
        />
      </div>
    </>
  );
}
