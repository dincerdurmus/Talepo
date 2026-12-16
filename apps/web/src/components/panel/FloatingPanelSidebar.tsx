"use client";

/**
 * YÜZEN PANEL MENÜSÜ (kurucu onayı, 2026-12-06).
 *
 * Kurucu bir tasarım videosu gösterdi: kenardan ayrık, köşeleri yuvarlak ince
 * bir menü; oka basınca sağa açılıyor, yazılar sırayla beliriyor; asistan
 * paneli menünün sağında açılıyor. Önizleme videosunu gördü, "biraz daha
 * transparan" dedi ve gerisini onayladı.
 *
 * KASMAMA KURALLARI (önceki menü genişliğini animasyonla değiştiriyordu; her
 * karede bütün sayfa yeniden diziliyordu):
 *   - Menü kartı hep 248 px genişliktedir; daraltılmış hâl yalnız görünen
 *     kısmın kırpılmasıdır (clip-path). Sayfa hiç yeniden dizilmez.
 *   - Hareketler yalnız transform, opacity ve clip-path ile yapılır.
 *   - İçerik itilmez; menü içeriğin üstüne açılır. Masaüstünde yer tutucu
 *     88 px sabittir.
 *   - Bulanık cam (backdrop-filter) yoktur; yarı saydam zemin vardır.
 *   - Hareket azaltmayı seçen kişide geçişler kapanır (globals.css).
 *
 * Telefonda menü başlıktaki düğmeyle soldan kayar; alttaki gezinme çubuğu
 * aynen kalır. Maira paneli yönlendiricidir (lib/panel/maira-router.ts):
 * aranan bir şeyse talep akışını o cümleyle açar (/talep?query=...), bir
 * sayfa soruluyorsa o sayfaya götürür, emin değilse seçenek sunar.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUp,
  Binoculars,
  Building2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lock,
  PieChart,
  Plus,
  X,
} from "lucide-react";

import {
  filterPanelNavItems,
  isPanelNavActive,
  panelMairaHrefs,
  TALEP_TEKLIF_NAV_HREFS,
  type PanelNavItem,
} from "@/components/panel/panel-nav";
import { MairaFace } from "@/components/request/talep/MairaFace";
import { formatPanelCountBadge } from "@/lib/offer/outgoing-offer-inbox";
import { getPlanDefinition, type PlanTierId } from "@/lib/membership/plans";
import type { FeatureKey } from "@/lib/membership/entitlements";
import {
  allowedMairaTargets,
  mairaOfftopic,
  mairaRequest,
  mairaSayForHref,
  routeMairaInput,
  type MairaRoute,
  type MairaRouteOption,
} from "@/lib/panel/maira-router";
import {
  resolveSignalRailProTools,
  SIGNAL_RAIL_LOCKED_HINT,
  type SignalRailProToolId,
} from "@/lib/panel/signal-rail-pro-tools";

/** Daraltılmış menünün görünen genişliği; kart hep `FLOATING_CARD_WIDTH_PX`. */
export const FLOATING_RAIL_WIDTH_PX = 72;
export const FLOATING_CARD_WIDTH_PX = 248;

/** Maira panelindeki örnek cümleler; firma kendi işini görür (kurucu, 2026-12-06). */
const PERSONAL_MAIRA_EXAMPLES = ["Gelen tekliflerim nerede?", "Talebimi düzenlemek istiyorum", "Oyuncu masası arıyorum"];
const COMPANY_MAIRA_EXAMPLES = ["Teklif verebileceğim talepler", "Verdiğim teklifler nerede?", "Ekibe kişi eklemek istiyorum"];

const PRO_TOOL_ICONS: Record<SignalRailProToolId, LucideIcon> = {
  firsatlar: Flame,
  takip: Binoculars,
  "teklif-zekasi": PieChart,
};

type MenuRow = {
  key: string;
  label: string;
  icon: LucideIcon;
  href: string | null;
  active: boolean;
  badge?: string;
  badgeAriaLabel?: string;
  locked?: boolean;
};

type MenuGroup = { title: string; order: number; rows: Array<MenuRow & { order: number }> };

function countBadge(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count > 99 ? "99+" : String(count);
}

function navBadge(
  href: string,
  unreadMessages: number,
  unreadIncomingOfferEvents: number,
  unreadOutgoingOfferEvents: number,
): { badge?: string; badgeAriaLabel?: string } {
  if (href === "/panel/mesajlar") {
    const badge = countBadge(unreadMessages);
    return { badge, badgeAriaLabel: badge ? `okunmamış ${badge} mesaj` : undefined };
  }
  if (href === "/panel/gelen-teklifler") {
    const badge = formatPanelCountBadge(unreadIncomingOfferEvents);
    const shown = badge === "0" ? undefined : badge;
    return { badge: shown, badgeAriaLabel: shown ? `okunmamış ${shown} gelen teklif` : undefined };
  }
  if (href === "/panel/teklifler") {
    const badge = formatPanelCountBadge(unreadOutgoingOfferEvents);
    const shown = badge === "0" ? undefined : badge;
    return { badge: shown, badgeAriaLabel: shown ? `okunmamış ${shown} teklif` : undefined };
  }
  return {};
}

export type FloatingPanelSidebarProps = {
  pathname: string;
  navItems: ReturnType<typeof filterPanelNavItems>;
  unreadMessages: number;
  unreadIncomingOfferEvents: number;
  unreadOutgoingOfferEvents: number;
  planTier: PlanTierId;
  features?: Partial<Record<FeatureKey, boolean>>;
  /** Telefonda menünün görünürlüğü (başlıktaki düğme). Masaüstünde menü hep görünür. */
  mobileOpen: boolean;
  onMobileClose: () => void;
  /**
   * Firma hesabı (kurucu, 2026-12-06: "firma hesaplarının menüsüyle başla").
   * Verilirse üst satırda firma logosu ve adı, altta teklif hakkı görünür;
   * gruplar firma menüsüne göre kurulur, "Yeni talep" satırı ve Pro araç
   * kataloğu gösterilmez (firma menüsü özellikleri zaten süzülmüştür).
   */
  company?: {
    name: string;
    logoUrl: string | null;
    planLabel: string;
    quotaUnlimited: boolean;
    quotaRemaining: number | null;
  };
};

export function FloatingPanelSidebar({
  pathname,
  navItems,
  unreadMessages,
  unreadIncomingOfferEvents,
  unreadOutgoingOfferEvents,
  planTier,
  features,
  mobileOpen,
  onMobileClose,
  company,
}: FloatingPanelSidebarProps) {
  const router = useRouter();
  const view = useSearchParams().get("view");
  const tracking = pathname === "/panel/takiplerim" || (pathname === "/panel/firsatlar" && view === "tracking");
  const [open, setOpen] = useState(false);
  const [maira, setMaira] = useState(false);
  const [ask, setAsk] = useState("");
  /** Son soru ve Maira'nın cevabı; yönlendirme kısa bir cümleyle söylenir. */
  const [exchange, setExchange] = useState<{
    asked: string;
    say: string;
    options: MairaRouteOption[];
    thinking?: boolean;
  } | null>(null);
  const goTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (goTimer.current) window.clearTimeout(goTimer.current);
  }, []);
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);

  /* Sayfa değişince menü ve Maira kapanır (render sırasında, efektsiz). */
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
    setMaira(false);
    setTip(null);
  }

  const closeAll = useCallback(() => {
    setOpen(false);
    setMaira(false);
    setTip(null);
    onMobileClose();
  }, [onMobileClose]);

  // Telefonda ilk dokunuşta yazıları göster. Maira açılınca dar simge şeridi kalır.
  const [wasMobileOpen, setWasMobileOpen] = useState(mobileOpen);
  if (wasMobileOpen !== mobileOpen) {
    setWasMobileOpen(mobileOpen);
    if (!mobileOpen) setMaira(false);
  }
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    desktop.addEventListener("change", closeAll);
    return () => desktop.removeEventListener("change", closeAll);
  }, [closeAll]);

  const expanded = mobileOpen ? !maira : open;
  const anyOpen = open || maira || mobileOpen;
  useEffect(() => {
    if (!anyOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAll();
    };
    const onHeaderPress = (event: PointerEvent) => {
      if (event.target instanceof Element &&
        event.target.closest(".tp-panel-band") &&
        !event.target.closest(".tp-panel-menu-button")) closeAll();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onHeaderPress);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onHeaderPress);
    };
  }, [anyOpen, closeAll]);

  const groups = useMemo<MenuGroup[]>(() => {
    const row = (item: PanelNavItem): MenuRow => ({
      key: `${item.href}-${item.label}`,
      label: item.label,
      icon: item.icon,
      href: item.href,
      active: isPanelNavActive(pathname, item.href, item.exact),
      ...navBadge(item.href, unreadMessages, unreadIncomingOfferEvents, unreadOutgoingOfferEvents),
    });
    const pick = (hrefs: readonly string[]) =>
      hrefs
        .map((href) => navItems.find((item) => item.href === href))
        .filter((item): item is PanelNavItem => Boolean(item))
        .map(row);
    const proRows: MenuRow[] = resolveSignalRailProTools(features, pathname).map((tool) => ({
      key: `pro-${tool.id}`,
      label: tool.title,
      icon: PRO_TOOL_ICONS[tool.id],
      href: tool.href,
      active: tracking ? tool.id === "takip" && !tool.locked : tool.active,
      locked: tool.locked,
    }));
    /* Yazıların sırayla belirmesi için her satırın sırası (ilk üçü üst satırlar). */
    let order = 3;
    const base = [
      { title: "Ana", rows: pick(["/", "/panel", "/panel/analiz"]) },
      { title: "Talep ve teklif", rows: pick(TALEP_TEKLIF_NAV_HREFS) },
    ];
    const account = { title: "Hesap", rows: pick(["/panel/mesajlar", "/panel/profil", "/panel/firma", "/panel/plan"]) };
    /* Firma: menüde kalan bütün firma sayfaları (Fırsatlar, envanter, ekip...) kendi grubunda. */
    const listed = new Set(["/", "/panel", "/panel/analiz", ...TALEP_TEKLIF_NAV_HREFS, "/panel/mesajlar", "/panel/profil", "/panel/firma", "/panel/plan"]);
    const companyRows = navItems.filter((item) => !listed.has(item.href)).map(row);
    return (company
      ? [...base, { title: "Firma", rows: companyRows }, account]
      : [...base, { title: "Pro Araçlar", rows: proRows }, account])
      .filter((group) => group.rows.length > 0)
      .map((group) => ({
        title: group.title,
        order: order++,
        rows: group.rows.map((r) => ({ ...r, order: order++ })),
      }));
  }, [company, features, navItems, pathname, tracking, unreadIncomingOfferEvents, unreadMessages, unreadOutgoingOfferEvents]);

  const planLabel = getPlanDefinition(planTier).label;
  const proLocked = groups.some((group) => group.rows.some((row) => row.locked));

  const lastOrder = groups.at(-1)?.rows.at(-1)?.order ?? 3;

  const showTip = (label: string, target: HTMLElement) => {
    if (open) return;
    const rect = target.getBoundingClientRect();
    setTip({ label, top: rect.top + rect.height / 2 });
  };

  const toggleMaira = () => {
    const next = !maira;
    setTip(null);
    /* Telefonda yer dar: Maira açılınca menü ince hâline döner. */
    if (next && window.innerWidth < 1024) setOpen(false);
    setMaira(next);
  };

  /* Yönlendirici, etkin menü ve üst çubuk bağlantılarını kullanır. */
  const routeContext = useMemo(() => {
    const tools = resolveSignalRailProTools(features, pathname);
    return {
      hrefs: panelMairaHrefs(navItems),
      pro: {
        firsatlar: tools.some((tool) => tool.id === "firsatlar" && !tool.locked),
        takip: tools.some((tool) => tool.id === "takip" && !tool.locked),
      },
      company: Boolean(company),
    };
  }, [company, features, navItems, pathname]);

  /** Sonucu uygular: sayfaya git, talep aç ya da seçenek göster. */
  const applyRoute = (text: string, route: MairaRoute) => {
    if (route.kind === "empty") return;
    if (route.kind === "choose") {
      setExchange({ asked: text, say: route.say, options: route.options });
      return;
    }
    setExchange({ asked: text, say: route.say, options: [] });
    if (goTimer.current) window.clearTimeout(goTimer.current);
    /* Cevabı okumaya kısa bir süre; sonra sayfa açılır ve panel kendiliğinden kapanır. */
    goTimer.current = window.setTimeout(() => {
      setExchange(null);
      closeAll();
      router.push(route.href);
    }, 700);
  };

  /*
   * KURALLAR EMİN DEĞİLSE YAPAY ZEKÂ (kurucu, 2026-12-06). Cümle sınıflandırılır
   * (sayfa, talep, ilgisiz, belirsiz); Maira'nın cümlesi yine sabittir.
   * Cevap 6 saniyede gelmez ya da belirsizse kuralların seçenekleri kalır.
   */
  const askAi = async (text: string, fallback: Extract<MairaRoute, { kind: "choose" }>) => {
    setExchange({ asked: text, say: "", options: [], thinking: true });
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6_500);
    try {
      const response = await fetch("/api/maira-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, allowed: allowedMairaTargets(routeContext) }),
        signal: controller.signal,
      });
      const data = (await response.json()) as {
        ok?: boolean;
        verdict?: { kind?: string; href?: string };
      };
      const verdict = data?.ok ? data.verdict : null;
      if (verdict?.kind === "navigate" && typeof verdict.href === "string") {
        applyRoute(text, { kind: "navigate", href: verdict.href, say: mairaSayForHref(verdict.href) });
      } else if (verdict?.kind === "request") {
        applyRoute(text, mairaRequest(text));
      } else if (verdict?.kind === "offtopic") {
        applyRoute(text, mairaOfftopic(routeContext));
      } else {
        applyRoute(text, fallback);
      }
    } catch {
      applyRoute(text, fallback);
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const submitAsk = (value: string = ask) => {
    const text = value.trim();
    const route = routeMairaInput(text, routeContext);
    if (route.kind === "empty" || exchange?.thinking) return;
    setAsk("");
    if (route.kind === "choose" && route.askAi) {
      void askAi(text, route);
      return;
    }
    applyRoute(text, route);
  };

  const navClass = [
    "tp-fsb",
    expanded ? "is-open" : "",
    mobileOpen ? "is-shown" : "",
  ].join(" ");

  return (
    <>
      {/* Masaüstünde içerik için sabit yer: menü açılınca sayfa yeniden dizilmez. */}
      <div className="tp-fsb-slot hidden shrink-0 lg:block" style={{ width: FLOATING_RAIL_WIDTH_PX + 16 }} aria-hidden />

      <button
        type="button"
        aria-label="Menüyü kapat"
        tabIndex={anyOpen ? 0 : -1}
        onClick={closeAll}
        className={`tp-fsb-scrim fixed inset-0 z-[55] cursor-default border-0 bg-[#07100e]/30 p-0 ${anyOpen ? "is-on" : ""}`}
      />

      <nav
        id="panel-sidebar"
        aria-label="Panel menüsü"
        data-plan={planTier}
        className={`${navClass} ${mobileOpen ? "" : "max-lg:invisible"} fixed bottom-3 left-3 top-3 z-[60] flex flex-col rounded-[24px] border border-white/10 py-3 text-white`}
        style={{ width: FLOATING_CARD_WIDTH_PX }}
      >
        {company ? (
          <div className="grid h-12 shrink-0 grid-cols-[72px_1fr] items-center" title={company.name}>
            <span className="justify-self-center flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl text-white" style={{ background: "color-mix(in srgb, var(--plan-accent) 35%, transparent)" }}>
              {company.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={company.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-4 w-4" />
              )}
            </span>
            <span className="tp-fsb-lbl flex min-w-0 flex-col pr-3" style={{ ["--i" as string]: 0 }}>
              <span className="truncate text-[14px] font-semibold">{company.name}</span>
              <span className="text-[11px] text-white/60">{company.planLabel} · Aktif</span>
            </span>
          </div>
        ) : (
          <div className="grid h-12 shrink-0 grid-cols-[72px_1fr] items-center">
            <Link
              href="/"
              aria-label="Ana sayfa"
              className="justify-self-center flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-700 to-teal-400 text-sm font-extrabold tracking-tighter text-white"
            >
              tp
            </Link>
            <span className="tp-fsb-lbl text-[19px] font-bold tracking-[-0.05em]" style={{ ["--i" as string]: 0 }}>
              tale<span className="text-white/40">po</span>
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleMaira}
          onMouseEnter={(event) => showTip("Maira'ya sor", event.currentTarget)}
          onMouseLeave={() => setTip(null)}
          aria-expanded={maira}
          aria-label="Maira'ya sor"
          className="tp-fsb-row mt-2 grid h-12 shrink-0 grid-cols-[72px_1fr] items-center text-left"
        >
          <span
            className={`justify-self-center flex h-10 w-10 items-center justify-center rounded-full ${maira ? "ring-2 ring-teal-300/60" : ""}`}
          >
            <MairaFace size={36} scene={false} />
          </span>
          <span className="tp-fsb-lbl text-[14px] font-semibold" style={{ ["--i" as string]: 1 }}>
            Maira&apos;ya sor
          </span>
        </button>

        {company ? null : (
          <Link
            href="/talep"
            onMouseEnter={(event) => showTip("Yeni talep", event.currentTarget)}
            onMouseLeave={() => setTip(null)}
            aria-label="Yeni talep"
            className="tp-fsb-row mt-1 grid h-12 shrink-0 grid-cols-[72px_1fr] items-center"
          >
            <span className="justify-self-center flex h-10 w-10 items-center justify-center rounded-[13px] bg-white text-[#0f1f1d]">
              <Plus className="h-5 w-5" strokeWidth={2.25} />
            </span>
            <span className="tp-fsb-lbl text-[14px] font-semibold" style={{ ["--i" as string]: 2 }}>
              Yeni talep
            </span>
          </Link>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {groups.map((group) => {
            return (
              <div key={group.title} className="mt-1.5">
                <div className="grid h-6 grid-cols-[72px_1fr] items-center">
                  <span aria-hidden className="tp-fsb-dv justify-self-center h-px w-[18px] bg-white/20" />
                  <span
                    className="tp-fsb-lbl text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/55"
                    style={{ ["--i" as string]: group.order }}
                  >
                    {group.title}
                  </span>
                </div>
                {group.rows.map((row) => {
                  const Icon = row.icon;
                  const label = row.badgeAriaLabel ? `${row.label}, ${row.badgeAriaLabel}` : row.label;
                  const inner = (
                    <>
                      <span
                        className={`relative justify-self-center flex h-10 w-10 items-center justify-center rounded-xl ${
                          row.active ? "bg-teal-600 text-white" : row.locked ? "text-white/40" : "text-white/72"
                        }`}
                        style={row.active && company ? { background: "var(--plan-primary)" } : undefined}
                      >
                        <Icon className="h-[19px] w-[19px]" strokeWidth={1.9} />
                        {row.badge ? (
                          <span aria-hidden className="tp-fsb-dot absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-[#13241f]" />
                        ) : null}
                        {row.locked ? (
                          <Lock aria-hidden className="absolute bottom-1 right-1 h-3 w-3 text-white/60" strokeWidth={2.2} />
                        ) : null}
                      </span>
                      <span
                        className={`tp-fsb-lbl flex min-w-0 items-center justify-between gap-2 pr-3.5 text-[14px] ${
                          row.active ? "font-semibold text-white" : row.locked ? "text-white/70" : "font-medium text-white/80"
                        }`}
                        style={{ ["--i" as string]: row.order }}
                      >
                        <span className={row.locked ? "text-[13px] leading-4" : "truncate"}>{row.label}</span>
                        {row.badge ? (
                          <span aria-hidden className="min-w-5 rounded-full bg-orange-500 px-1.5 py-0.5 text-center text-[11px] font-bold tabular-nums text-[#1a0d03]">
                            {row.badge}
                          </span>
                        ) : row.locked ? (
                          <span className="rounded-[5px] border border-white/20 px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.06em] text-white/70">
                            <span aria-hidden>PRO</span><span className="sr-only">Profesyonel</span>
                          </span>
                        ) : null}
                      </span>
                    </>
                  );
                  return row.href && !row.locked ? (
                    <Link
                      key={row.key}
                      href={row.href}
                      onNavigate={closeAll}
                      aria-label={label}
                      aria-current={row.active ? "page" : undefined}
                      onMouseEnter={(event) => showTip(row.badge ? `${row.label} · ${row.badge}` : row.label, event.currentTarget)}
                      onMouseLeave={() => setTip(null)}
                      className="tp-fsb-row grid h-11 grid-cols-[72px_1fr] items-center"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div
                      key={row.key}
                      role="group"
                      aria-disabled="true"
                      aria-label={`${row.label}, kilitli`}
                      onMouseEnter={(event) => showTip(`${row.label} · Profesyonel`, event.currentTarget)}
                      onMouseLeave={() => setTip(null)}
                      className="grid h-11 cursor-default grid-cols-[72px_1fr] items-center"
                    >
                      {inner}
                    </div>
                  );
                })}
              </div>
            );
          })}
          {proLocked ? (
            <p className="tp-fsb-lbl px-[18px] pt-2 text-[11px] leading-4 text-white/55" style={{ ["--i" as string]: lastOrder + 1 }}>
              {SIGNAL_RAIL_LOCKED_HINT}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => {
            if (mobileOpen) {
              if (maira) setMaira(false);
              else closeAll();
              return;
            }
            setTip(null);
            setOpen((value) => !value);
          }}
          aria-expanded={expanded}
          aria-label={expanded ? (mobileOpen ? "Menüyü kapat" : "Menüyü daralt") : "Menüyü aç"}
          className="tp-fsb-row mt-1 grid h-11 shrink-0 grid-cols-[72px_1fr] items-center text-left text-white/80"
        >
          <span className="justify-self-center flex h-8 w-8 items-center justify-center rounded-[10px] border border-white/20">
            {expanded ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </span>
          <span className="tp-fsb-lbl flex flex-col text-[13px]" style={{ ["--i" as string]: lastOrder + 2 }}>
            {mobileOpen ? "Menüyü kapat" : "Menüyü daralt"}
            <span className="text-[11px] text-white/55">
              {company
                ? company.quotaUnlimited
                  ? "Sınırsız teklif"
                  : `${company.quotaRemaining ?? 0} teklif hakkı`
                : `${planLabel} plan`}
            </span>
          </span>
        </button>
      </nav>

      <div
        aria-hidden
        className={`tp-fsb-tip pointer-events-none fixed left-[96px] top-0 z-[70] hidden whitespace-nowrap rounded-lg border border-white/12 bg-[#0e1c19] px-2.5 py-1.5 text-[12.5px] font-medium text-white lg:block ${tip && !open ? "is-on" : ""}`}
        style={{ ["--y" as string]: `${(tip?.top ?? 0) - 15}px` }}
      >
        {tip?.label}
      </div>

      <section
        aria-label="Maira"
        aria-hidden={!maira}
        inert={!maira}
        className={`tp-fsb-maira fixed bottom-3 right-3 top-3 z-[60] flex flex-col rounded-[24px] border border-white/10 text-white lg:right-auto lg:w-[360px] ${maira ? "is-open" : ""} ${open ? "is-shift" : ""}`}
        style={{ left: FLOATING_RAIL_WIDTH_PX + 24 }}
      >
        <div className="flex items-center gap-2.5 border-b border-white/10 px-4 pb-3 pt-4">
          <MairaFace size={30} scene={false} />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">Maira</p>
            <p className="text-[11.5px] text-teal-200">Talep aç ya da bir sayfa sor</p>
          </div>
          <button
            type="button"
            onClick={toggleMaira}
            tabIndex={maira ? 0 : -1}
            aria-label="Maira'yı kapat"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
          <p className="max-w-[92%] self-start rounded-[14px] rounded-bl-[4px] bg-white/10 px-3 py-2.5 text-[14px] leading-[1.45]">
            Ne arıyorsun ya da nereye bakmak istiyorsun? Yaz, seni doğru yere götüreyim.
          </p>
          {exchange ? (
            <>
              <p className="max-w-[88%] self-end rounded-[14px] rounded-br-[4px] bg-teal-500/30 px-3 py-2.5 text-[14px] leading-[1.45]">
                {exchange.asked}
              </p>
              {exchange.thinking ? (
                <p
                  aria-label="Maira düşünüyor"
                  className="tp-fsb-typing flex gap-1 self-start rounded-[14px] rounded-bl-[4px] bg-white/10 px-3.5 py-3"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                </p>
              ) : (
                <p className="max-w-[92%] self-start rounded-[14px] rounded-bl-[4px] bg-white/10 px-3 py-2.5 text-[14px] leading-[1.45]">
                  {exchange.say}
                </p>
              )}
              {exchange.options.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {exchange.options.map((option) => (
                    <Link
                      key={option.href}
                      href={option.href}
                      tabIndex={maira ? 0 : -1}
                      onClick={closeAll}
                      className="rounded-full border border-teal-300/35 px-3 py-2 text-[13px] text-teal-50"
                    >
                      {option.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col items-start gap-2">
              {(company ? COMPANY_MAIRA_EXAMPLES : PERSONAL_MAIRA_EXAMPLES).map((example) => (
                <button
                  key={example}
                  type="button"
                  tabIndex={maira ? 0 : -1}
                  onClick={() => submitAsk(example)}
                  className="rounded-full border border-teal-300/35 px-3 py-2 text-left text-[13px] text-teal-50"
                >
                  {example}
                </button>
              ))}
            </div>
          )}
        </div>
        <form
          className="p-3"
          onSubmit={(event) => {
            event.preventDefault();
            submitAsk();
          }}
        >
          <label htmlFor="tp-fsb-ask" className="sr-only">
            Maira&apos;ya yaz
          </label>
          <div className="flex items-center gap-2 rounded-[14px] border border-white/15 bg-white/[0.07] py-1 pl-3 pr-1">
            <input
              id="tp-fsb-ask"
              value={ask}
              onChange={(event) => setAsk(event.target.value)}
              tabIndex={maira ? 0 : -1}
              placeholder="Maira'ya yaz"
              className="min-w-0 flex-1 border-0 bg-transparent text-[15px] text-white outline-none placeholder:text-white/45"
            />
            <button
              type="submit"
              tabIndex={maira ? 0 : -1}
              aria-label="Gönder"
              disabled={!ask.trim()}
              className="flex h-11 w-11 items-center justify-center rounded-[11px] bg-teal-400 text-[#04201d] disabled:opacity-40"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.4} />
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
