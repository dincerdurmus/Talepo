"use client";

import Link from "next/link";
import { CompanyReadOnlyNotice, CompanyWriteScope } from "@/components/panel/CompanyWriteScope";
import { canMutateCompanyWorkspace } from "@/lib/membership/company-permissions";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  Bell,
  BellRing,
  Building2,
  FileText,
  Flame,
  LayoutDashboard,
  MessageCircle,
  Plus,
  Search,
  UserRound,
  Menu,
} from "lucide-react";


import { FloatingPanelSidebar } from "@/components/panel/FloatingPanelSidebar";
import {
  PanelAccountMenu,
  type PanelAccountMenuHandle,
  type PanelCompanyOption,
} from "@/components/panel/PanelAccountMenu";
import { PlanBadge } from "@/components/panel/PlanBadge";
import {
  filterPanelNavItems,
  getResponsiveBottomNavVariant,
  isPanelNavActive,
  PANEL_NAV_ITEMS,
  PANEL_NOTIFICATIONS_HREF,
} from "@/components/panel/panel-nav";
import {
  formatPanelCountBadge,
} from "@/lib/offer/outgoing-offer-inbox";
import {
  OFFER_INBOX_BADGE_EVENT,
  type OfferInboxBadgeEventDetail,
} from "@/lib/offer/offer-inbox-badge-events";
import { getPlanThemeStyle } from "@/lib/membership/plan-visuals";
import { getPlanDefinition, type PlanTierId } from "@/lib/membership/plans";
import type { FeatureKey } from "@/lib/membership/entitlements";

export type PanelUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  membershipNumber?: string | null;
  platformRole: "USER" | "SUPPORT" | "MODERATOR" | "ANALYST" | "ADMIN" | "SUPER_ADMIN";
};

export type PanelWorkspace = {
  mode: "personal" | "corporate";
  companyId?: string | null;
  companyName?: string | null;
  companyLogoUrl?: string | null;
  companyRole?: string;
  planTier: PlanTierId;
  planLabel: string;
  quotaUnlimited: boolean;
  quotaRemaining: number | null;
};

type PanelShellProps = {
  user: PanelUser;
  unreadNotifications: number;
  unreadMessages: number;
  unreadIncomingOfferEvents?: number;
  unreadOutgoingOfferEvents?: number;
  dbUnavailable?: boolean;
  features?: Partial<Record<FeatureKey, boolean>>;
  workspace?: PanelWorkspace;
  companies?: PanelCompanyOption[];
  children: React.ReactNode;
};

function formatNavCountBadge(count: number): string | undefined {
  return formatPanelCountBadge(count);
}

function outgoingOffersBadgeAria(count: number): string | undefined {
  if (count <= 0) return undefined;
  const display = count > 99 ? "99+" : String(count);
  return `okunmamış ${display} teklif`;
}

function sidebarLinkAriaLabel(label: string, badgeAriaLabel?: string) {
  return badgeAriaLabel ? `${label}, ${badgeAriaLabel}` : label;
}

function getInitials(name: string | null | undefined, email: string | null | undefined) {
  const source = name?.trim() || email?.trim() || "K";
  const parts = source.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }

  return source.slice(0, 2).toUpperCase();
}

function isNavActive(pathname: string, href: string, exact?: boolean) {
  return isPanelNavActive(pathname, href, exact);
}

function getPanelPageTitle(pathname: string) {
  if (pathname === "/panel") return "Sayfam";
  if (pathname.includes("/duzenle")) return "Talebi düzelt";
  if (pathname.startsWith("/panel/taleplerim")) return "Taleplerim";
  if (pathname.startsWith("/panel/gelen-teklifler")) return "Gelen teklifler";
  if (pathname.includes("/panel/talepler/") && pathname.endsWith("/teklif")) {
    return "Teklif ver";
  }
  if (pathname.startsWith("/panel/talepler")) return "Talepleri keşfet";
  if (pathname.startsWith("/panel/teklifler")) return "Tekliflerim";
  if (pathname.startsWith("/panel/firsatlar")) return "Fırsatlar";
  if (pathname.startsWith("/panel/analiz")) return "Analiz";
  /* 98+ Part III (2026-09-01): yüzeyin kendisi dürüstçe kural tabanlı —
     başlık "AI" vaadi taşıyamaz (sahte premium yasağı). */
  if (pathname.startsWith("/panel/asistan")) return "Teklif taslağı";
  if (pathname.startsWith("/panel/takiplerim")) return "Takiplerim";
  if (pathname.startsWith("/panel/uyarilar")) return "Takiplerim";
  if (pathname.startsWith("/panel/kayitli-aramalar")) return "Takiplerim";
  if (pathname.startsWith("/panel/envanter")) return "Gizli envanter";
  if (pathname.startsWith("/panel/ekip")) return "Ekip";
  if (pathname.startsWith("/panel/firma/yeni")) return "Yeni firma oluştur";
  if (pathname.startsWith("/panel/firma")) return "Firma profili";
  if (pathname === "/panel/plan") return "Planım";
  if (pathname.startsWith("/panel/plan/")) return "Plan";
  if (pathname.startsWith("/panel/mesajlar")) return "Mesajlar";
  if (pathname.startsWith("/panel/bildirimler")) return "Bildirimler";
  if (pathname.startsWith("/panel/profil")) return "Profil";
  return "Çalışma alanı";
}

function OpportunityTitle() {
  const params = useSearchParams();
  return params.get("view") === "radar" ? "Talepo Radar" : "Fırsatlar";
}

export function PanelShell({
  user,
  unreadNotifications,
  unreadMessages,
  unreadIncomingOfferEvents = 0,
  unreadOutgoingOfferEvents = 0,
  dbUnavailable = false,
  features,
  workspace,
  companies = [],
  children,
}: PanelShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const accountMenuRef = useRef<PanelAccountMenuHandle>(null);
  const displayName = user.name?.trim() || "Kullanıcı";
  const triggerName = user.name?.trim().split(/\s+/)[0] ?? null;
  const initials = getInitials(user.name, user.email);
  const mode = workspace?.mode ?? "personal";
  const isCorporate = mode === "corporate";
  const planTier = workspace?.planTier ?? "STANDARD";
  const planThemeStyle = getPlanThemeStyle(planTier);
  const navItems = filterPanelNavItems(PANEL_NAV_ITEMS, features, mode);
  const bottomNavVariant = getResponsiveBottomNavVariant(features, mode);
  const companyName = workspace?.companyName?.trim() || "Firma";
  const companyLogoUrl = workspace?.companyLogoUrl ?? null;
  const pageTitle = getPanelPageTitle(pathname);
  const trade = pathname === "/panel/teklifler" ||
    /^\/panel\/(?:taleplerim|gelen-teklifler)(?:\/[^/]+)?$/.test(pathname);
  const messaging = pathname === "/panel/mesajlar" || pathname.startsWith("/panel/mesajlar/");
  const notifications = pathname === "/panel/bildirimler";
  const proTools = pathname === "/panel/firsatlar" || pathname === "/panel/takiplerim";
  const accountPage = pathname === "/panel/plan" || pathname === "/panel/profil" || pathname === "/panel/firma";
  const panelSection = trade || messaging || notifications || proTools || accountPage;
  const overview = pathname === "/panel" || pathname === "/panel/talepler" || panelSection;
  const darkHeader = panelSection || (pathname === "/panel" && !isCorporate);
  /* Telefonda yüzen menünün görünürlüğü; sayfa değişince kapanır. */
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileNavPath, setMobileNavPath] = useState(pathname);
  if (mobileNavPath !== pathname) {
    setMobileNavPath(pathname);
    setMobileNavOpen(false);
  }
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), [setMobileNavOpen]);
  // Server counts stay authoritative: an optimistic override is keyed by the
  // server snapshot it was applied to, so a refreshed layout discards it.
  const serverBadgeKey = `${workspace?.companyId ?? user.id}:${unreadIncomingOfferEvents}:${unreadOutgoingOfferEvents}`;
  const [badgeOverride, setBadgeOverride] = useState<{
    key: string;
    incoming: number;
    outgoing: number;
  } | null>(null);
  const activeOverride =
    badgeOverride && badgeOverride.key === serverBadgeKey ? badgeOverride : null;
  const liveIncomingUnread = activeOverride
    ? activeOverride.incoming
    : unreadIncomingOfferEvents;
  const liveOutgoingUnread = activeOverride
    ? activeOverride.outgoing
    : unreadOutgoingOfferEvents;

  useEffect(() => {
    const onBadgeUpdate = (event: Event) => {
      const detail = (event as CustomEvent<OfferInboxBadgeEventDetail>).detail;
      if (!detail) return;
      setBadgeOverride((current) => {
        const base =
          current && current.key === serverBadgeKey
            ? current
            : {
                key: serverBadgeKey,
                incoming: unreadIncomingOfferEvents,
                outgoing: unreadOutgoingOfferEvents,
              };
        if (detail.role === "buyer") {
          return {
            ...base,
            incoming: detail.mode === "clear" ? 0 : Math.max(0, base.incoming - 1),
          };
        }
        return {
          ...base,
          outgoing: detail.mode === "clear" ? 0 : Math.max(0, base.outgoing - 1),
        };
      });
    };
    window.addEventListener(OFFER_INBOX_BADGE_EVENT, onBadgeUpdate);
    return () => window.removeEventListener(OFFER_INBOX_BADGE_EVENT, onBadgeUpdate);
  }, [serverBadgeKey, unreadIncomingOfferEvents, unreadOutgoingOfferEvents]);

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) router.refresh();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [router]);

  const mobileOffers = (
    <MobileLink
      href="/panel/teklifler"
      icon={FileText}
      label="Tekliflerim"
      active={isNavActive(pathname, "/panel/teklifler")}
      badge={formatNavCountBadge(liveOutgoingUnread)}
      badgeAriaLabel={outgoingOffersBadgeAria(liveOutgoingUnread)}
    />
  );
  const mobileMessages = (
    <MobileLink
      href="/panel/mesajlar"
      icon={MessageCircle}
      label="Mesajlar"
      active={isNavActive(pathname, "/panel/mesajlar")}
      badge={unreadMessages > 0 ? unreadMessages : undefined}
      badgeAriaLabel={unreadMessages > 0 ? `${formatNavCountBadge(unreadMessages)} okunmamış mesaj` : undefined}
    />
  );

  const accountActions = (
    <div className="relative z-50 flex shrink-0 items-center gap-2">
      <Link
        href={PANEL_NOTIFICATIONS_HREF}
        aria-label={
          unreadNotifications > 0
            ? `Bildirimler, ${unreadNotifications} okunmamış`
            : "Bildirimler"
        }
        className="talepo-header-action talepo-header-action--notify"
      >
        <span className="talepo-header-action-well" aria-hidden="true">
          {unreadNotifications > 0 ? (
            <BellRing />
          ) : (
            <Bell />
          )}
        </span>
        {unreadNotifications > 0 ? (
          <span className="talepo-header-action-unread" />
        ) : null}
      </Link>

      <PanelAccountMenu
        ref={accountMenuRef}
        displayName={displayName}
        triggerName={overview ? (isCorporate ? companyName : displayName) : triggerName}
        triggerTone={darkHeader ? "ink" : "default"}
        companyMark={overview && isCorporate ? { image: companyLogoUrl, initials: getInitials(companyName, null) } : undefined}
        email={user.email}
        membershipNumber={user.membershipNumber}
        image={user.image}
        initials={initials}
        isCorporate={isCorporate}
        canViewTeam={features?.team_management === true}
        companyName={workspace?.companyName}
        activeCompanyId={workspace?.companyId}
        companies={companies}
        platformRole={user.platformRole}
        planLabel={
          workspace?.planLabel ?? getPlanDefinition("STANDARD").label
        }
      />
    </div>
  );

  const menuButton = mobileNavOpen && overview ? (
    <button
      type="button"
      onClick={closeMobileNav}
      aria-label="Menüyü kapat"
      aria-controls="panel-sidebar"
      aria-expanded
      className="tp-panel-menu-button lg:hidden"
    >
      <Menu className="h-5 w-5" />
    </button>
  ) : (
    <button
      type="button"
      onClick={() => setMobileNavOpen(true)}
      aria-label="Menüyü aç"
      aria-controls="panel-sidebar"
      aria-expanded={mobileNavOpen}
      className="tp-panel-menu-button flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-teal-900/12 bg-white text-[#0b2522] lg:hidden"
    >
      <Menu className="h-5 w-5" />
    </button>
  );

  return (
    <CompanyWriteScope canWrite={!isCorporate || canMutateCompanyWorkspace(workspace?.companyRole)}>
    <main
      className={`talepo-plan-theme min-h-screen bg-[#edf3f1] text-[#0b2522]${isCorporate ? " tp-corp" : ""}${overview ? " tp-panel-overview" : ""}`}
      style={planThemeStyle}
      data-plan={planTier}
    >
      {overview && (
        <header className={`tp-panel-band${darkHeader ? " tp-panel-band-dark" : ""}`}>
          <div className="tp-panel-inner tp-panel-nav">
            {menuButton}
            {pathname === "/panel/talepler" ? (
              <PanelBackLink pathname={pathname} />
            ) : (
              <Link href="/panel" aria-label="Talepo, Sayfam" className="tp-panel-brand">
                tale<span>po</span>
              </Link>
            )}
            <div className="tp-panel-location">
              {pathname === "/panel/firsatlar" && features?.talepo_radar ? <OpportunityTitle /> : pageTitle}
              <button
                type="button"
                onClick={() => accountMenuRef.current?.openMenu()}
                title={workspace?.planLabel}
              >
                {isCorporate ? "Firma hesabı" : "Bireysel hesap"}
              </button>
            </div>
            {accountActions}
          </div>
        </header>
      )}
      <div className={overview ? "flex w-full" : "flex min-h-screen w-full"}>
        <FloatingPanelSidebar
          pathname={pathname}
          navItems={navItems}
          unreadMessages={unreadMessages}
          unreadIncomingOfferEvents={liveIncomingUnread}
          unreadOutgoingOfferEvents={liveOutgoingUnread}
          planTier={planTier}
          features={features}
          mobileOpen={mobileNavOpen}
          onMobileClose={closeMobileNav}
          company={
            isCorporate
              ? {
                  name: companyName,
                  logoUrl: companyLogoUrl,
                  planLabel: workspace?.planLabel ?? getPlanDefinition("STANDARD").label,
                  quotaUnlimited: workspace?.quotaUnlimited ?? true,
                  quotaRemaining: workspace?.quotaRemaining ?? null,
                }
              : undefined
          }
        />

        <section className={overview ? "tp-panel-body min-w-0 flex-1" : "min-w-0 flex-1 px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] pt-4 sm:px-6 lg:pb-8 lg:px-8"}>
          <div className={proTools ? "tp-panel-inner tp-pro-tools" : overview ? "tp-panel-inner" : "mx-auto w-full max-w-[1320px]"}>
            {!overview && (
            <header
              className={
                isCorporate
                  ? "tp-corp-topbar relative z-40 flex items-center justify-between gap-3 overflow-visible rounded-[20px] border border-teal-950/[0.08] bg-white px-2.5 py-2 sm:px-3"
                  : "relative z-40 flex items-center justify-between gap-3 overflow-visible rounded-[18px] border border-teal-900/10 bg-[#f7fbfa] px-3.5 py-2.5 shadow-[0_8px_24px_rgba(15,31,29,0.05)] sm:px-5"
              }
            >
              {isCorporate ? null : (
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] rounded-t-[18px] bg-[#0f766e]"
                  aria-hidden
                />
              )}
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {menuButton}
                {isCorporate ? (
                  /*
                   * Firma üst çubuğu (kurucu, 2026-12-06: "teknoloji firmasına
                   * yakışır"): logo, firma adı ve plan. Sayfa başlığı artık
                   * sayfanın kendisinde; dokununca hesap menüsü açılır.
                   */
                  <button
                    type="button"
                    onClick={() => accountMenuRef.current?.openMenu()}
                    aria-label={`${companyName}, hesap menüsünü aç`}
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[14px] bg-[#f3f8f6] py-1 pl-1 pr-3 text-left transition hover:bg-[#e8f1ee]"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[#0f766e] text-[13px] font-bold text-white">
                      {companyLogoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={companyLogoUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        getInitials(companyName, null)
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold leading-5 text-[#0b2522]">
                        {companyName}
                      </span>
                      <span className="block truncate text-[12px] leading-4 text-[#4b635f]">
                        Firma hesabı · {workspace?.planLabel ?? getPlanDefinition("STANDARD").label} planı
                      </span>
                    </span>
                  </button>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold tracking-tight text-[#0f1f1d] sm:text-base">
                        {pageTitle}
                      </p>
                      <button
                        type="button"
                        onClick={() => accountMenuRef.current?.openMenu()}
                        className="mt-0.5 block max-w-full truncate text-left text-[12px] leading-4 text-[#46635d] transition hover:text-teal-900"
                      >
                        <span className="sm:hidden">Kişisel hesap</span>
                        <span className="hidden sm:inline">Kişisel çalışma alanı</span>
                      </button>
                    </div>
                    <div className="hidden sm:block">
                      <PlanBadge
                        planTier={planTier}
                        planLabel={workspace?.planLabel ?? getPlanDefinition("STANDARD").label}
                        size="sm"
                        showStandard
                        linked
                      />
                    </div>
                  </>
                )}
              </div>

              {accountActions}
            </header>
            )}

            {dbUnavailable && (
              <div className="mt-4 rounded-[20px] border border-[#efb8b0] bg-[#fff1ee] px-4 py-4 text-sm leading-6 text-[#8b352b]">
                Supabase veritabanına bağlanılamıyor. Giriş yaptınız ancak talep
                ve panel verileri yüklenemez. Supabase projenizi kontrol edip{" "}
                <code className="rounded bg-white/80 px-1.5 py-0.5 text-xs">
                  .env
                </code>{" "}
                dosyasındaki bağlantı bilgilerini güncelleyin.
              </div>
            )}

            <div className={overview ? undefined : "mt-4"}>
              {overview && !proTools ? null : isCorporate && isCorporateTopLevel(pathname, navItems) ? null : (
                <PanelBackLink pathname={pathname} />
              )}
              {isCorporate && !canMutateCompanyWorkspace(workspace?.companyRole) && <CompanyReadOnlyNotice />}
              {trade ? <div className="trade-panel">{children}</div> : children}
            </div>
          </div>
        </section>
      </div>

      <nav
        className="tp-panel-dock lg:hidden"
        hidden={mobileNavOpen}
        aria-label="Panel gezinme"
      >
        <div className="tp-dock-links">
          <MobileLink
            href="/panel"
            icon={LayoutDashboard}
            label="Sayfam"
            active={isNavActive(pathname, "/panel", true)}
          />
          {bottomNavVariant === "professional" ? (
            <MobileLink
              href="/panel/firsatlar"
              icon={Flame}
              label="Fırsatlar"
              active={isNavActive(pathname, "/panel/firsatlar")}
            />
          ) : isCorporate ? (
            mobileOffers
          ) : (
            <MobileLink
              href="/panel/talepler"
              icon={Search}
              label="Keşfet"
              active={isNavActive(pathname, "/panel/talepler")}
            />
          )}

          <Link
            href={isCorporate ? "/panel/talepler" : "/talep"}
            aria-label={isCorporate ? "Talepleri keşfet" : "Talep oluştur"}
            aria-current={isCorporate && isNavActive(pathname, "/panel/talepler") ? "page" : undefined}
            className="tp-dock-action"
          >
            {isCorporate ? <Search size={27} strokeWidth={1.8} aria-hidden /> : <Plus size={27} strokeWidth={1.65} aria-hidden />}
          </Link>

          {bottomNavVariant === "professional" ? mobileOffers : mobileMessages}
          {bottomNavVariant === "professional" ? mobileMessages : isCorporate ? (
            <MobileLink
              href="/panel/firma"
              icon={Building2}
              label="Firma"
              active={isNavActive(pathname, "/panel/firma")}
            />
          ) : (
            <MobileLink
              href="/panel/profil"
              icon={UserRound}
              label="Profil"
              active={isNavActive(pathname, "/panel/profil")}
            />
          )}
        </div>
      </nav>
    </main>
    </CompanyWriteScope>
  );
}

/**
 * Firma hesabında menüdeki sayfalarda "Geri" düğmesi gösterilmez (kurucu,
 * 2026-12-06: tasarım onayı); menü her zaman orada. Alt sayfalarda kalır.
 */
function isCorporateTopLevel(pathname: string, navItems: ReturnType<typeof filterPanelNavItems>) {
  if (pathname === "/panel/firma") return true;
  return navItems.some((item) => item.href.split("?")[0] === pathname);
}

function PanelBackLink({ pathname }: { pathname: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  if (pathname.startsWith("/panel/taleplerim/")) return null;
  if (/^\/panel\/talepler\/[^/]+(?:\/teklif)?\/?$/.test(pathname)) return null;

  const frostBackClass =
    "talepo-cloud-pill mb-2 px-3.5 py-2 text-sm font-medium text-teal-950/50 transition hover:text-[#0f1f1d]";

  // Canonical list destinations — fixed Links, never history.
  if (pathname === "/panel/talepler") {
    const href =
      searchParams.get("from") === "takiplerim"
        ? "/panel/takiplerim"
        : "/panel";
    return (
      <Link href={href} className="tp-panel-brand" aria-label="Talepo, geri" title="Geri">
        tale<span>po</span>
      </Link>
    );
  }

  if (pathname === "/panel/taleplerim") {
    return (
      <Link href="/panel" className={frostBackClass}>
        <ArrowLeft className="h-4 w-4 shrink-0" />
        Geri
      </Link>
    );
  }

  if (pathname === "/panel") return null;
  if (/^\/panel\/gelen-teklifler\/[^/]+$/.test(pathname)) return null;
  if (/^\/panel\/profil\/[^/]+$/.test(pathname)) return null;
  if (/^\/panel\/firma-profil\/[^/]+$/.test(pathname)) return null;

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/panel");
    }
  };

  return (
    <button type="button" onClick={handleBack} className={frostBackClass}>
      <ArrowLeft className="h-4 w-4 shrink-0" />
      Geri
    </button>
  );
}

function MobileLink({
  href,
  icon: Icon,
  label,
  active = false,
  badge,
  badgeAriaLabel,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active?: boolean;
  badge?: number | string;
  badgeAriaLabel?: string;
}) {
  const visibleBadge =
    badge !== undefined && badge !== 0 && badge !== "0";
  const displayBadge =
    typeof badge === "number" ? formatNavCountBadge(badge) : badge;
  const linkLabel = sidebarLinkAriaLabel(label, badgeAriaLabel);

  return (
    <Link
      href={href}
      aria-label={
        href === "/panel/talepler"
          ? sidebarLinkAriaLabel("Talepleri keşfet", badgeAriaLabel)
          : linkLabel
      }
      aria-current={active ? "page" : undefined}
      className="tp-dock-link min-h-11"
    >
      <span className="relative">
        <Icon size={23} strokeWidth={1.58} aria-hidden />
        {visibleBadge && displayBadge && (
          <span
            className="tp-dock-count"
            aria-hidden="true"
          >
            {displayBadge}
          </span>
        )}
      </span>
      <span>{label}</span>
    </Link>
  );
}
