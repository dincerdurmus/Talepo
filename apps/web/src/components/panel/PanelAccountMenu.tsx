"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  forwardRef,
  useImperativeHandle,
  useState,
} from "react";
import {
  ArrowUpRight,
  X,
  Building2,
  ChevronDown,
  ClipboardList,
  Compass,
  CreditCard,
  FileText,
  Inbox,
  LayoutDashboard,
  MessageCircle,
  LogOut,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";

import { useMairaBalance } from "./useMairaBalance";
import { MembershipNumberLabel } from "@/components/panel/MembershipNumberLabel";
import { useHoverDisclosure } from "@/hooks/useHoverDisclosure";

export type PanelCompanyOption = {
  id: string;
  name: string;
};

export type PanelAccountMenuHandle = {
  openMenu: () => void;
};

type PanelAccountMenuProps = {
  displayName: string;
  triggerName: string | null;
  email: string | null;
  membershipNumber?: string | null;
  image: string | null;
  initials: string;
  isCorporate: boolean;
  canViewTeam?: boolean;
  companyName?: string | null;
  companyMark?: { image: string | null; initials: string };
  activeCompanyId?: string | null;
  companies: PanelCompanyOption[];
  platformRole: "USER" | "SUPPORT" | "MODERATOR" | "ANALYST" | "ADMIN" | "SUPER_ADMIN";
  planLabel: string;
  surface?: "panel" | "public";
  triggerTone?: "default" | "ink";
  navigateToPanelOnCompany?: boolean;
  onCompanyContextChange?: (companyId: string | null) => void;
};

function getPlatformRoleLabel(
  role: PanelAccountMenuProps["platformRole"],
) {
  if (role === "SUPPORT") return "Sup";
  if (role === "MODERATOR") return "Mod";
  if (role === "ANALYST") return "Analist";
  if (role === "ADMIN") return "A";
  if (role === "SUPER_ADMIN") return "SA";
  return null;
}

// Mounted only while the signed-in account menu is open.
function MairaBalanceLink({ close }: { close: () => void }) {
  const { balance } = useMairaBalance();
  return (
    <Link href="/panel/plan#maira-kredileri" prefetch={false} role="menuitem" onClick={close} className="talepo-account-menu-item">
      <Sparkles aria-hidden />
      Maira kredilerim
      {balance && (
        <span className="ml-auto rounded-full bg-teal-50 px-2 py-1 text-xs font-medium tabular-nums text-teal-800">
          {balance.remaining.toLocaleString("tr-TR")} kredi
        </span>
      )}
    </Link>
  );
}

export const PanelAccountMenu = forwardRef<
  PanelAccountMenuHandle,
  PanelAccountMenuProps
>(function PanelAccountMenu(
  {
    displayName,
    triggerName,
    email,
    membershipNumber,
    image,
    initials,
    isCorporate,
    canViewTeam,
    companyName,
    companyMark,
    activeCompanyId,
    companies,
    platformRole,
    planLabel,
    surface = "panel",
    triggerTone = "default",
    navigateToPanelOnCompany = false,
    onCompanyContextChange,
  },
  ref,
) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const { rootRef, ...accountMenu } = useHoverDisclosure();
  const inCompanyContext = Boolean(activeCompanyId);
  const hasCompanies = companies.length > 0;
  const platformRoleLabel = getPlatformRoleLabel(platformRole);
  const isPublic = surface === "public";
  const triggerImage = companyMark ? companyMark.image : image;

  useImperativeHandle(
    ref,
    () => ({
      openMenu: accountMenu.openMenu,
    }),
    [accountMenu.openMenu],
  );

  async function setCompanyContext(companyId: string | null) {
    setBusy(true);
    setSwitchError(null);
    try {
      const response = await fetch("/api/membership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set-company-context",
          companyId,
        }),
      });
      const data = (await response.json()) as { ok?: boolean };
      if (!response.ok || !data.ok) {
        setSwitchError(response.status === 403
          ? "Bu firmaya erişimin yok. Çalışma alanı listesini yenilemek için sayfayı yenile."
          : "Çalışma alanı değiştirilemedi. Tekrar dene.");
        return;
      }
      accountMenu.close();
      onCompanyContextChange?.(companyId);
      if (!isPublic) {
        // Fetch the whole workspace with the new cookie, even on /panel itself.
        // Concurrent router.replace and refresh can reuse the previous account.
        window.location.replace("/panel");
        return;
      } else if (navigateToPanelOnCompany && companyId) {
        router.push("/panel");
      }
      router.refresh();
    } catch {
      setSwitchError("Çalışma alanı değiştirilemedi. Bağlantını kontrol edip tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={rootRef} className="relative z-50"
      onKeyDown={(event) => {
        if (event.key === "Escape") event.currentTarget.querySelector("button")?.focus();
      }}
      onBlurCapture={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) accountMenu.close();
      }}>
      <button
        type="button"
        {...accountMenu.getTriggerProps()}
        onFocus={undefined}
        aria-label="Hesap menüsü"
        className={`talepo-header-action talepo-header-action--account${
          triggerTone === "ink" ? " talepo-header-action--ink" : ""
        }`}
      >
        {triggerImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={triggerImage}
            alt={companyMark ? companyName ?? "Firma" : displayName}
            className="talepo-header-action-avatar"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div
            className={`talepo-header-action-avatar talepo-header-action-avatar--fallback${
              isCorporate ? " talepo-header-action-avatar--company" : ""
            }`}
          >
            {companyMark?.initials ?? initials}
          </div>
        )}
        {triggerName ? (
          <span className="talepo-header-action-name hidden max-w-24 truncate text-[13px] font-medium sm:block">
            {triggerName}
            {platformRoleLabel ? (
              <span
                className={`ml-1.5 text-[11px] font-semibold ${
                  triggerTone === "ink"
                    ? "text-amber-200/80"
                    : "text-amber-800/75"
                }`}
              >
                {platformRoleLabel}
              </span>
            ) : null}
          </span>
        ) : null}
        <ChevronDown
          className={`talepo-header-action-chevron hidden h-3.5 w-3.5 transition sm:block ${
            accountMenu.open ? "rotate-180" : ""
          }`}
        />
      </button>

      {accountMenu.open && (
        <div {...accountMenu.getMenuProps()} className="talepo-account-menu talepo-account-compact">
          <div className="talepo-account-profile">
            <div className="talepo-account-initials" aria-hidden>{initials.slice(0,2)}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{displayName}</p>
              {email && <p className="truncate text-xs text-teal-50/80">{email}</p>}
            </div>
            <button type="button" aria-label="Hesap menüsünü kapat" onClick={() => {
              rootRef.current?.querySelector("button")?.focus();
              accountMenu.close();
            }}><X size={18}/></button>
          </div>
          <div className="talepo-account-tier">
            <span>Plan · {planLabel}</span>
            {membershipNumber && <MembershipNumberLabel membershipNumber={membershipNumber}/>}
          </div>

          <MairaBalanceLink close={accountMenu.close} />

          {platformRole !== "USER" && (
            <div className="talepo-account-menu-divider talepo-account-menu-section">
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => accountMenu.close()}
                className="talepo-account-menu-item talepo-account-menu-item--admin"
              >
                <span className="talepo-account-menu-admin-well" aria-hidden="true">
                  <ShieldCheck />
                </span>
                <span className="talepo-account-menu-admin-label">
                  Admin Paneli
                </span>
                <ArrowUpRight className="ml-auto" aria-hidden />
              </Link>
            </div>
          )}

          <details open={!hasCompanies} className="talepo-account-menu-divider talepo-switch">
            <summary aria-label="Çalışma alanları" className="talepo-workspace-toggle">
              <span className="truncate">{inCompanyContext ? companyName ?? "Firma" : "Kişisel çalışma alanı"}</span>
              <span className="text-teal-700">{hasCompanies ? "Değiştir" : "Firma seçenekleri"}</span>
            </summary>
            <div className="talepo-account-menu-workspace">
              {inCompanyContext ? (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void setCompanyContext(null)}
                  className="talepo-account-menu-item"
                >
                  <UserRound />
                  Kişisel çalışma alanı
                </button>
              ) : (
                <div className="talepo-account-menu-item talepo-account-menu-item--active">
                  <UserRound />
                  <span className="min-w-0 flex-1 truncate">
                    Kişisel çalışma alanı
                  </span>
                  <span className="talepo-account-menu-marker">Aktif</span>
                </div>
              )}

              {hasCompanies
                ? companies.map((company) => {
                    const active = activeCompanyId === company.id;
                    if (active) {
                      return (
                        <div
                          key={company.id}
                          className="talepo-account-menu-item talepo-account-menu-item--active"
                        >
                          <Building2 />
                          <span className="min-w-0 flex-1 truncate">
                            {company.name}
                          </span>
                          <span className="talepo-account-menu-marker">Aktif</span>
                        </div>
                      );
                    }

                    const label =
                      companies.length === 1
                        ? "Kurumsal hesaba geç"
                        : `${company.name} hesabına geç`;

                    return (
                      <button
                        key={company.id}
                        type="button"
                        role="menuitem"
                        disabled={busy}
                        onClick={() => void setCompanyContext(company.id)}
                        className="talepo-account-menu-item"
                      >
                        <Building2 />
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                      </button>
                    );
                  })
                : (
                  <Link
                    href="/panel/firma/yeni"
                    role="menuitem"
                    onClick={() => accountMenu.close()}
                    className="talepo-account-menu-item talepo-account-menu-item--stack"
                  >
                    <Building2 />
                    <span className="min-w-0">
                      <span className="block font-medium text-[#0f1f1d]">
                        Firma hesabı oluştur
                      </span>
                      <span className="mt-0.5 block text-[11px] font-normal leading-4 text-teal-950/50">
                        Ekibinizle çalışmak için bir firma alanı açın.
                      </span>
                    </span>
                  </Link>
                )}

              {isPublic && !hasCompanies ? (
                <Link
                  href="/panel/bildirimler"
                  role="menuitem"
                  onClick={() => accountMenu.close()}
                  className="talepo-account-menu-item"
                >
                  <UserPlus />
                  Firmaya bağlan
                </Link>
              ) : null}

              {hasCompanies ? (
                <Link
                  href="/panel/firma/yeni"
                  role="menuitem"
                  onClick={() => accountMenu.close()}
                  className="talepo-account-menu-item"
                >
                  <Building2 />
                  Yeni firma oluştur
                </Link>
              ) : null}
            </div>
          </details>
          {switchError && <p role="alert" className="px-2 py-1 text-sm text-red-800">{switchError}</p>}

          <div className="talepo-shortcuts">
            <Link
              href="/panel"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <LayoutDashboard />
              Sayfam
            </Link>

            <Link
              href="/panel/talepler"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <Compass />
              Talepleri keşfet
            </Link>

            {!inCompanyContext && (
              <>
                <Link
                  href="/panel/taleplerim"
                  role="menuitem"
                  onClick={() => accountMenu.close()}
                  className="talepo-account-menu-item"
                >
                  <FileText />
                  Taleplerim
                </Link>
                <Link
                  href="/panel/gelen-teklifler"
                  role="menuitem"
                  onClick={() => accountMenu.close()}
                  className="talepo-account-menu-item"
                >
                  <Inbox />
                  Gelen teklifler
                </Link>
              </>
            )}

            <Link
              href="/panel/teklifler"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <ClipboardList />
              Tekliflerim
            </Link>

            <Link
              href="/panel/mesajlar"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <MessageCircle />
              Mesajlar
            </Link>
          </div>

          <div className="talepo-account-menu-divider talepo-account-menu-section">
            <Link
              href="/panel/profil"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <UserRound />
              Profilim
            </Link>

            <Link
              href="/panel/plan"
              role="menuitem"
              onClick={() => accountMenu.close()}
              className="talepo-account-menu-item"
            >
              <CreditCard />
              Plan ve üyelik
            </Link>

            {isCorporate && canViewTeam !== false && (
              <Link
                href="/panel/ekip"
                role="menuitem"
                onClick={() => accountMenu.close()}
                className="talepo-account-menu-item"
              >
                <Users />
                Ekip
              </Link>
            )}

            {inCompanyContext && (
              <Link
                href="/panel/firma"
                role="menuitem"
                onClick={() => accountMenu.close()}
                className="talepo-account-menu-item"
              >
                <Building2 />
                Firma profili
              </Link>
            )}
          </div>

          <div className="talepo-account-menu-divider">
            <button
              type="button"
              role="menuitem"
              onClick={() => signOut({ callbackUrl: "/" })}
              className="talepo-account-menu-item talepo-account-menu-item--logout"
            >
              <LogOut />
              Çıkış yap
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
