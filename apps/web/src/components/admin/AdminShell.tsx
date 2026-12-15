"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Activity, ArrowUpRight, Bell, Building2, ChevronRight, ClipboardCheck, FileText, FolderTree, HandCoins, LayoutDashboard, Menu, PanelsTopLeft, ShieldCheck, StickyNote, Coins, GraduationCap, Tags, Users, Search, ChartNoAxesCombined, UserCog, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { adminRoleLabels, adminGroups, filterAdminMenu } from "@/lib/admin-navigation";
import { useAdminSection } from "./AdminWorkspace";
import type { PlatformRole } from "@/lib/auth/platform-admin";

const icons = { overview: LayoutDashboard, users: Users, memberships: UserCog, reports: ChartNoAxesCombined, companies: Building2, requests: FileText, review: ClipboardCheck, offers: HandCoins, categories: FolderTree, operations: ShieldCheck, health: Activity, notifications: Bell, curation: Tags, notes: StickyNote, ai: Coins, learning: GraduationCap };

type AdminShellProps = {
  name: string | null;
  role: PlatformRole;
  title: string;
  activePath?: string;
  children: ReactNode;
};

export function AdminShell({ name, role, title, children, activePath }: AdminShellProps) {
  const route = usePathname();
  const pathname = activePath || route;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const items = filterAdminMenu(role, query);
  const section = useAdminSection(role);
  const home = pathname === "/admin";
  const closeNavigation = () => { setMobileOpen(false); setQuery(""); };
  const initials = (name || "Talepo").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr-TR");

  function navigation() {
    return <>
      <div className="admin-brand-area">
        <a href={home ? "#overview" : "/admin"} className="admin-wordmark" aria-label="Talepo yönetim merkezi" onClick={closeNavigation}>
          <span className="admin-logo-mark" aria-hidden="true">t<span>+</span></span>talepo<span className="admin-logo-dot">.</span>
        </a>
        <div className="admin-menu-search">
          <Search size={16} aria-hidden="true" />
          <input aria-label="Menüde ara" placeholder="Menüde ara" value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); }
              if (event.key === "Enter" && items.length === 1) {
                event.currentTarget.closest(".admin-brand-area")?.nextElementSibling?.querySelector("a")?.click();
              }
            }} />
          {query && <button aria-label="Aramayı temizle" type="button" onClick={() => setQuery("")}><X size={15} /></button>}
        </div>
      </div>
      <nav className="admin-navigation" aria-label="Yönetim menüsü">
        {!items.length && <p className="admin-menu-no-results" role="status">Eşleşen menü yok.</p>}
        {adminGroups.map(group => {
          const links = items.filter(item => item.group === group);
          if (!links.length) return null;
          return <div className="admin-nav-group" key={group}>
            <p>{group}</p>
            {links.map(item => {
              const Icon = icons[item.icon];
              const active = home ? item.href === section.href : item.href !== "/admin" && (pathname === item.href || pathname.startsWith(item.href + "/"));
              const props = {
                className: "admin-nav-link", "data-active": active, "aria-current": active ? "page" as const : undefined,
                onClick: closeNavigation,
              };
              const label = <><Icon size={17} /><span>{item.label}</span></>;
              if (home && (item.href.includes("#") || item.icon === "overview")) {
                return <a key={item.href} href={"#" + item.icon} {...props}>{label}</a>;
              }
              return <Link key={item.href} href={item.href} prefetch={false} {...props}>{label}</Link>;
            })}
          </div>;
        })}
      </nav>
      <div className="admin-sidebar-footer">
        <Link href="/panel" className="admin-return-link"><PanelsTopLeft size={17} />Kullanıcı paneline dön<ArrowUpRight size={15} /></Link>
        <div className="admin-sidebar-user"><span className="admin-avatar">{initials}</span><div><strong>{name || "Talepo yöneticisi"}</strong><small>{adminRoleLabels[role]}</small></div></div>
      </div>
    </>;
  }

  return <div className="admin-signature admin-shell">
    <a href="#admin-main" onClick={event => { event.preventDefault(); document.getElementById("admin-main")?.focus(); }} className="admin-skip-link">İçeriğe geç</a>
    <aside className="admin-sidebar" aria-label="Yönetim gezinmesi">{navigation()}</aside>
    <div className="admin-main-column">
      <header className="admin-topbar">
        <div className="admin-breadcrumb">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild><Button variant="ghost" size="icon" className="admin-mobile-trigger" aria-label="Yönetim menüsünü aç"><Menu /></Button></SheetTrigger>
            <SheetContent side="left" className="admin-signature admin-mobile-sidebar">
              <SheetHeader className="sr-only"><SheetTitle>Yönetim menüsü</SheetTitle><SheetDescription>Yetkiniz olan Talepo yönetim sayfaları.</SheetDescription></SheetHeader>
              {navigation()}
            </SheetContent>
          </Sheet>
          {home ? <a href="#overview">Yönetim</a> : <Link href="/admin">Yönetim</Link>}<ChevronRight size={14} aria-hidden="true" /><span>{home ? section.label : title}</span>
        </div>
        <div className="admin-topbar-actions">
          <Button asChild variant="ghost" size="sm" className="admin-notes-link"><Link href="/admin/notlar"><StickyNote />İç notlar</Link></Button>
          <Badge variant="secondary" className="admin-header-role">{adminRoleLabels[role]}</Badge>
          <span className="admin-avatar" title={name || "Talepo yöneticisi"} aria-label={name || "Talepo yöneticisi"}>{initials}</span>
        </div>
      </header>
      <main id="admin-main" tabIndex={-1} className="admin-content">{children}</main>
      <footer className="admin-page-footer"><ShieldCheck size={14} />Yönetim işlemleri oturumunuz ve yetkileriniz kapsamında doğrulanır.<span>Talepo yönetim merkezi</span></footer>
    </div>
  </div>;
}
