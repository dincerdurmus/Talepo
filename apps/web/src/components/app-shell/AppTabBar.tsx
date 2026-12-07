"use client";

/**
 * Uygulamanın cam alt menüsü (kurucu onayı, 2026-12-07, tasarım C).
 *
 * Yalnız telefon uygulamasının içinde görünür: html etiketinde data-app varsa
 * CSS onu açar (globals.css, "Uygulama modu"). Tarayıcıdaki sitede hiç çizilmez
 * gibi durur; işaret yoksa display:none kalır.
 *
 * Ortadaki düğme Maira'dır ve talep yazmayı açar. "Menü" yüzen cam menüyü
 * açar: panelin içindeysek PanelShell bir geri çağırma verir, dışarıdaysak
 * panel ?menu=1 ile açılır ve menü kendiliğinden gelir.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { Compass, FileText, Flame, LayoutList, Menu, MessageCircle } from "lucide-react";

import { MairaCharacter } from "@/components/request/talep/MairaCharacter";
import { isAppTabBarHiddenPath } from "@/lib/app-shell/app-mode";

export type AppTabBarVariant = "personal" | "corporate";

type Props = {
  variant?: AppTabBarVariant;
  unreadMessages?: number;
  /** Panelin içinde verilir; yoksa Menü paneli ?menu=1 ile açar. */
  onOpenMenu?: () => void;
  /** Sayfa kendi alt boşluğunu bırakıyorsa (panel) akıştaki boşluk çizilmez. */
  withSpacer?: boolean;
};

type Item = { href: string; label: string; icon: LucideIcon; exact?: boolean; badge?: number };

function isActive(pathname: string, href: string, exact?: boolean): boolean {
  const path = href.split("?")[0] ?? href;
  if (exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

function TabLink({ item, pathname }: { item: Item; pathname: string }) {
  const active = isActive(pathname, item.href, item.exact);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`tp-app-tab relative flex min-h-11 min-w-[54px] flex-col items-center justify-center gap-1 text-[10.5px] font-semibold ${
        active ? "text-white" : "text-white/55"
      }`}
    >
      <Icon className={`h-[22px] w-[22px] ${active ? "text-[#5eead4]" : ""}`} strokeWidth={1.9} aria-hidden />
      {item.label}
      {item.badge && item.badge > 0 ? (
        <span className="absolute -top-0.5 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#5eead4] px-1 text-[10px] font-bold text-[#04100e]">
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      ) : null}
    </Link>
  );
}

export function AppTabBar({
  variant = "personal",
  unreadMessages = 0,
  onOpenMenu,
  withSpacer = true,
}: Props) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();

  const left: Item[] =
    variant === "corporate"
      ? [
          { href: "/panel/firsatlar", label: "Fırsatlar", icon: Flame },
          { href: "/panel/teklifler", label: "Tekliflerim", icon: FileText },
        ]
      : [
          { href: "/", label: "Keşfet", icon: Compass, exact: true },
          { href: "/panel/taleplerim", label: "Taleplerim", icon: LayoutList },
        ];
  const messages: Item = {
    href: "/panel/mesajlar",
    label: "Mesajlar",
    icon: MessageCircle,
    badge: unreadMessages,
  };
  const centerHref = variant === "corporate" ? "/panel/talepler" : "/talep";
  const centerLabel = variant === "corporate" ? "Talepleri keşfet" : "Maira ile talep yaz";

  const openMenu = () => {
    if (onOpenMenu) onOpenMenu();
    else router.push("/panel?menu=1");
  };

  return (
    <>
      {/* İçerik alt menünün altında kalmasın diye akıştaki boşluk. */}
      {withSpacer ? <div className="tp-app-only tp-app-spacer" aria-hidden /> : null}
      <nav aria-label="Uygulama menüsü" className="tp-app-only tp-app-tabbar">
        <div className="flex h-[68px] items-center justify-around px-1.5">
          {left.map((item) => (
            <TabLink key={item.href} item={item} pathname={pathname} />
          ))}
          <Link
            href={centerHref}
            aria-label={centerLabel}
            className="tp-app-maira -mt-7 flex h-[62px] w-[62px] shrink-0 items-center justify-center rounded-full bg-white"
          >
            <MairaCharacter mood="merhaba" animated={false} shadow={false} className="h-[52px] w-[52px]" />
          </Link>
          <TabLink item={messages} pathname={pathname} />
          <button
            type="button"
            onClick={openMenu}
            className="flex min-h-11 min-w-[54px] flex-col items-center justify-center gap-1 text-[10.5px] font-semibold text-white/55"
          >
            <Menu className="h-[22px] w-[22px]" strokeWidth={1.9} aria-hidden />
            Menü
          </button>
        </div>
      </nav>
    </>
  );
}

/** Kök düzende durur; panelde ve talep akışında kendini çizmez. */
export function GlobalAppTabBar() {
  const pathname = usePathname() ?? "/";
  if (isAppTabBarHiddenPath(pathname)) return null;
  return <AppTabBar />;
}
