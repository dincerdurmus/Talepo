import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Bell,
  Bookmark,
  Boxes,
  Building2,
  Crown,
  FileText,
  Flame,
  Home,
  Inbox,
  LayoutDashboard,
  MessageCircle,
  Search,
  UserRound,
  Users,
} from "lucide-react";

import type { FeatureKey } from "@/lib/membership/entitlements";

export type PanelNavItem = {
  href: string;
  icon: LucideIcon;
  label: string;
  mobileLabel?: string;
  exact?: boolean;
  /** If set, item is shown only when the feature entitlement is true. */
  requiresFeature?: FeatureKey;
  /** If set, item is shown when any listed feature is entitled. */
  requiresAnyFeature?: FeatureKey[];
  /** Hide when this feature is entitled (plan differentiation). */
  hideIfFeature?: FeatureKey;
  /** Restrict item to a workspace mode. Default: both. */
  workspace?: "personal" | "corporate" | "both";
};

export const TALEP_TEKLIF_NAV_HREFS = [
  "/panel/talepler",
  "/panel/taleplerim",
  "/panel/gelen-teklifler",
  "/panel/teklifler",
] as const;

export function isPanelNavActive(
  pathname: string,
  href: string,
  exact?: boolean,
) {
  const path = href.split("?")[0] ?? href;
  if (exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

export const PANEL_NAV_ITEMS: PanelNavItem[] = [
  {
    href: "/",
    icon: Home,
    label: "Ana sayfa",
    exact: true,
  },
  {
    href: "/panel",
    icon: LayoutDashboard,
    label: "Sayfam",
    exact: true,
  },
  {
    href: "/panel/talepler",
    icon: Search,
    label: "Talepleri keşfet",
    mobileLabel: "Keşfet",
  },
  {
    href: "/panel/taleplerim",
    icon: FileText,
    label: "Taleplerim",
    workspace: "personal",
  },
  {
    href: "/panel/gelen-teklifler",
    icon: Inbox,
    label: "Gelen teklifler",
    mobileLabel: "Gelen",
    workspace: "personal",
  },
  {
    href: "/panel/teklifler",
    icon: FileText,
    label: "Tekliflerim",
    mobileLabel: "Teklifler",
    requiresFeature: "submit_offer",
  },
  // Teklif taslağı remains a contextual capability (offer form / deep-link
  // /panel/asistan). It is not a primary sidebar destination.
  {
    href: "/panel/takiplerim",
    icon: Bookmark,
    label: "Takiplerim",
    mobileLabel: "Takip",
    requiresAnyFeature: ["saved_searches", "smart_alerts"],
  },
  {
    href: "/panel/firsatlar?view=ops",
    icon: Flame,
    label: "Fırsat Merkezi",
    mobileLabel: "Ops",
    workspace: "corporate",
    requiresFeature: "lead_distribution",
  },
  {
    href: "/panel/firsatlar",
    icon: Flame,
    label: "Fırsatlar",
    requiresFeature: "hot_opportunities",
    // Corporate sees Opportunity Center instead of duplicate Fırsatlar entry.
    hideIfFeature: "lead_distribution",
  },
  {
    href: "/panel/analiz",
    icon: BarChart3,
    label: "Analiz",
  },
  {
    href: "/panel/envanter",
    icon: Boxes,
    label: "Gizli envanter",
    mobileLabel: "Envanter",
    // Always visible in company workspace; page/API gate as paid add-on.
    workspace: "corporate",
  },
  {
    href: "/panel/ekip",
    icon: Users,
    label: "Ekip",
    workspace: "corporate",
    requiresFeature: "team_management",
  },
  { href: "/panel/plan", icon: Crown, label: "Plan" },
  { href: "/panel/mesajlar", icon: MessageCircle, label: "Mesajlar" },
  {
    href: "/panel/profil",
    icon: UserRound,
    label: "Profil",
    workspace: "personal",
  },
  {
    /* Firma profili menüde (kurucu, 2026-12-06): logo ve kapak buradan konur. */
    href: "/panel/firma",
    icon: Building2,
    label: "Firma profili",
    workspace: "corporate",
  },
];

export const PANEL_NOTIFICATIONS_HREF = "/panel/bildirimler";
export { Bell };

/** Bildirimler üst çubukta bulunur, menüde aynı bağlantıyı tekrarlamayız. */
export function panelMairaHrefs(items: readonly PanelNavItem[]) {
  return new Set([PANEL_NOTIFICATIONS_HREF, ...items.map(({ href }) => href.split("?")[0]!)]);
}

/**
 * Narrow-screen web bottom bar (lg:hidden). Not a native app nav.
 * Professional gets Fırsatlar + Tekliflerim; Standard keeps Talepleri keşfet + Profil.
 */
export function getResponsiveBottomNavVariant(
  features?: Partial<Record<FeatureKey, boolean>>,
  workspace: "personal" | "corporate" = "personal",
): "standard" | "professional" {
  const items = filterPanelNavItems(PANEL_NAV_ITEMS, features, workspace);
  const hasFirsatlar = items.some(
    (item) => item.href.split("?")[0] === "/panel/firsatlar",
  );
  const hasTeklifler = items.some((item) => item.href === "/panel/teklifler");
  return hasFirsatlar && hasTeklifler ? "professional" : "standard";
}

export function filterPanelNavItems(
  items: PanelNavItem[],
  features?: Partial<Record<FeatureKey, boolean>>,
  workspace: "personal" | "corporate" = "personal",
) {
  const seen = new Set<string>();

  return items.filter((item) => {
    const scope = item.workspace ?? "both";
    if (scope !== "both" && scope !== workspace) return false;
    if (item.requiresFeature && features?.[item.requiresFeature] !== true) {
      return false;
    }
    if (item.requiresAnyFeature && item.requiresAnyFeature.length > 0) {
      const any = item.requiresAnyFeature.some(
        (key) => features?.[key] === true,
      );
      if (!any) return false;
    }
    if (item.hideIfFeature && features?.[item.hideIfFeature] === true) {
      return false;
    }

    // Prefer first matching label per href within a workspace
    const key = `${item.href}:${item.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
