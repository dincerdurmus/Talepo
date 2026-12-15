import Link from "next/link";
import { ArrowRight, Building2, ChartNoAxesCombined, ChevronRight, ClipboardCheck, FileText, FolderTree, HandCoins, ShieldCheck, StickyNote, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AdminDailySummary } from "@/components/admin/AdminDailySummary";
import { AdminActivityChart } from "@/components/admin/AdminActivityChart";
import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";

type Counts = { userCount: number; companyCount: number; requestCount: number; offerCount: number; pendingCount: number | null };

export function AdminOverview({ role, counts, dateLabel }: { role: PlatformRole; counts: Counts; dateLabel: string }) {
  const analytics = hasAdminPermission(role, "analytics.view");
  const review = hasAdminPermission(role, "moderation.view");
  return <>
    <div className="admin-heading">
      <div><h1>Genel bakış</h1><p>{dateLabel}</p></div>
    </div>
    {review && counts.pendingCount !== null &&
      <Link href="/admin/inceleme" prefetch={false} className="admin-review-action" data-empty={counts.pendingCount === 0}>
        <ClipboardCheck size={22} />
        <span>
          <strong>{counts.pendingCount ? counts.pendingCount.toLocaleString("tr-TR") + " talep inceleme bekliyor" : "İnceleme bekleyen talep yok"}</strong>
          {counts.pendingCount > 0 && <small>Bu talepler henüz satıcılara görünmüyor.</small>}
        </span>
        <span>İncelemeyi aç <ArrowRight size={16} /></span>
      </Link>}
    {analytics && hasAdminPermission(role, "requests.view") && hasAdminPermission(role, "offers.view") && (
      <AdminDailySummary learning={hasAdminPermission(role, "categories.manage")} setup={role === "SUPER_ADMIN"} />
    )}
    <section className="admin-metrics" aria-label="Platform toplamları">
      {hasAdminPermission(role, "requests.view") && <Metric href="/admin/requests" icon={FileText} label="Talepler" value={counts.requestCount} />}
      {hasAdminPermission(role, "offers.view") && <Metric href="/admin/offers" icon={HandCoins} label="Teklifler" value={counts.offerCount} />}
      {hasAdminPermission(role, "users.view") && <Metric href="/admin/users" icon={Users} label="Kullanıcılar" value={counts.userCount} />}
      {analytics && <Metric href="/admin/companies" icon={Building2} label="Firmalar" value={counts.companyCount} />}
    </section>
    <div className="admin-overview-grid" data-chart={analytics}>
      {analytics && <AdminActivityChart />}
      <Card className="admin-panel">
        <div className="admin-panel-heading"><h2>Hızlı erişim</h2></div>
        <div className="admin-shortcuts">
          {hasAdminPermission(role, "users.view") && <Shortcut href="#memberships" icon={Users} label="Üyelik ve yetkiler" description="Hesap durumu, roller ve planlar" />}
          <Shortcut href="#operations" icon={ShieldCheck} label="Operasyon merkezi" description={review ? "Şikâyetler ve moderasyon" : "Platform hareketleri ve sağlık verileri"} />
          {hasAdminPermission(role, "categories.manage") && <Shortcut href="#categories" icon={FolderTree} label="Kategoriler" description="Kategori ekleme ve arşivleme" />}
          {analytics && <Shortcut href="#reports" icon={ChartNoAxesCombined} label="Dönem karşılaştırması" description="Talep, teklif ve üyelik eğilimleri" />}
          {!analytics && <Shortcut href="/admin/notlar" icon={StickyNote} label="İç notlar" description="Ekip notları ve yanıtlar" />}
        </div>
      </Card>
    </div>
  </>;
}

function Metric({ href, icon: Icon, label, value }: { href: string; icon: typeof Users; label: string; value: number }) {
  return <Link href={href} prefetch={false}><Card className="admin-metric">
    <div className="admin-metric-label"><span>{label}</span><span className="admin-metric-icon"><Icon size={17} /></span></div>
    <div className="admin-metric-line"><strong className="admin-metric-value">{value.toLocaleString("tr-TR")}</strong><ArrowRight size={15} /></div>
  </Card></Link>;
}

function Shortcut({ href, icon: Icon, label, description }: { href: string; icon: typeof Users; label: string; description: string }) {
  const body = <><span><Icon size={18} /></span><span><strong>{label}</strong><small>{description}</small></span><ChevronRight size={15} /></>;
  return href.startsWith("#") ? <a className="admin-shortcut" href={href}>{body}</a> : <Link className="admin-shortcut" href={href} prefetch={false}>{body}</Link>;
}
