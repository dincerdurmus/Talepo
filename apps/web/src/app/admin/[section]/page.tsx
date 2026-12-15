import type { Prisma } from "@/generated/prisma/client";
import { adminOffers } from "@/components/admin/AdminOffers";
import Link from "next/link";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { prisma } from "@/lib/prisma";
import { adminPermissions, hasAdminPermission, type AdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";
import { RequestOffersDrawer } from "@/components/admin/RequestOffersDrawer";
import { formatRequestNumber, parseRequestNumber } from "@/lib/request-number";
import { requestPublicationState } from "@/server/request/public-visibility";

const sections = ["users", "companies", "requests", "offers", "notifications", "curation"] as const;
type Section = (typeof sections)[number];
const pageSize = 30;
type UserFilters = { time: string; role: string; plan: string; company: string; requestNumber: string; page: number };

export default async function AdminDataPage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { section } = await params;
  const raw = await searchParams;
  const query = Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  if (!sections.includes(section as Section)) notFound();
  const sectionPermission = section === "users" ? "users.view" : section === "requests" ? "requests.view" : section === "offers" ? "offers.view" : "analytics.view";
  let admin;
  try { admin = await requirePlatformAdmin(sectionPermission); }
  catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  const permissions = adminPermissions(admin.platformRole);
  if (!hasAdminPermission(admin.platformRole, sectionPermission)) notFound();
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) {
    if (section === "offers") redirect("/admin");
    notFound();
  }
  if (section === "offers") return adminOffers(admin, query.page, query);
  const canSeeBilling = permissions.includes("billing.view");
  const canSeeAdmin = admin.platformRole === "SUPER_ADMIN";
  const roleOptions = Object.entries(roleLabels).filter(([role]) => canSeeAdmin || role !== "SUPER_ADMIN");
  const filters: UserFilters = {
    time: ["7", "30", "90"].includes(query.time) ? query.time : "all",
    role: roleOptions.some(([role]) => role === query.role) ? query.role : "",
    plan: canSeeBilling && Object.hasOwn(planLabels, query.plan) ? query.plan : "",
    company: Object.hasOwn(companyLabels, query.company) ? query.company : "",
    requestNumber: query.requestNumber?.trim() ?? "",
    page: Math.min(100000, Math.max(1, Math.trunc(Number(query.page)) || 1)),
  };
  const title = { users: "Kullanıcılar", companies: "Firmalar", requests: "Talepler", offers: "Teklifler", notifications: "Bildirim akışı", curation: "Varlık kürasyonu" }[section as Section];
  const invalidNumber = section === "requests" && filters.requestNumber &&
    (!/^(?:TLP-REQ-)?\d+$/i.test(filters.requestNumber) || !parseRequestNumber(filters.requestNumber) || Number(parseRequestNumber(filters.requestNumber)) > 2147483647);
  const data = invalidNumber ? [] : await loadRows(section as Section, admin.platformRole, permissions, filters);
  const rows = data.slice(0, pageSize);
  function pageHref(page: number) {
    const params = new URLSearchParams({ page: String(page) });
    const keys = section === "users" ? ["role", "plan", "time", "company"] as const : section === "requests" ? ["requestNumber"] as const : [];
    for (const key of keys) if (filters[key] && filters[key] !== "all") params.set(key, filters[key]);
    return `/admin/${section}?${params}`;
  }
  const activeFilterLabels = section === "users" ? [
    filters.time !== "all" ? `Zaman: Son ${filters.time} gün` : null,
    filters.role ? `Rol: ${roleLabels[filters.role] ?? filters.role}` : null,
    filters.plan ? `Plan: ${planLabels[filters.plan] ?? filters.plan}` : null,
    filters.company ? `Firma: ${companyLabels[filters.company] ?? filters.company}` : null,
  ].filter((label): label is string => Boolean(label)) : [];
  const columns = rows.length ? Object.keys(rows[0]).filter(key => key !== "companyId") : [];
  const formClass = "mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4";
  const submitClass = "cursor-pointer rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90";
  const resetClass = "rounded-xl border border-border px-4 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground";
  const linkClass = "font-medium text-primary underline-offset-4 hover:underline";
  function displayCell(row: Record<string, unknown>, key: string) {
    const value = row[key];
    if (key === "id") return <span className="font-mono text-xs">{String(value)}</span>;
    if (key === "requestNumber" || (key === "title" && section === "requests")) {
      return <Link prefetch={false} href={`/admin/requests/${String(row.id)}`} className={linkClass}>
        {key === "requestNumber" ? formatRequestNumber(value as number | null) : String(value ?? "Talep")}
      </Link>;
    }
    if (key === "name" && section === "users") {
      return <Link prefetch={false} href={`/admin/users/${String(row.id)}`} className={linkClass}>
        {String(value ?? row.membership ?? "Kullanıcı")}
      </Link>;
    }
    if (key === "offers" && section === "requests" && Array.isArray(value)) {
      return <RequestOffersDrawer canViewOffers={permissions.includes("offers.view")} requestTitle={String(row.title ?? "Talep")}
        requestId={String(row.id)} offers={value} />;
    }
    if (key === "company" && section === "companies" && typeof value === "object" && value && "id" in value) {
      return <Link prefetch={false} href={`/admin/companies/${String(value.id)}`} className={linkClass}>
        {String("name" in value ? value.name : "Firma")}
      </Link>;
    }
    if (key === "plan" && typeof value === "object" && value && "companyId" in value && "companyName" in value && "companyStatus" in value) {
      return <><span>{String("tier" in value ? value.tier : "—")} · </span>
        {permissions.includes("analytics.view")
          ? <Link prefetch={false} href={`/admin/companies/${String(value.companyId)}`} className={linkClass}>
            {String(value.companyName)} · {String(value.companyStatus)}
          </Link> : String(value.companyStatus)}
      </>;
    }
    if (key === "status") return statusLabels[String(value)] ?? String(value ?? "—");
    if (key === "type" && section === "notifications") return notificationLabels[String(value)] ?? String(value);
    return String(value ?? "—");
  }
  return <AdminShell name={admin.name} role={admin.platformRole} title={title}>
    <Link href="/admin" className="text-sm text-primary hover:underline">← Yönetim paneline dön</Link>
    <div className="mt-6">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Bu sayfada {rows.length} kayıt gösteriliyor.</p>
      {activeFilterLabels.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label="Aktif filtreler">
        {activeFilterLabels.map(label => <span key={label} className="rounded-full border border-primary/25 bg-accent px-3 py-1 text-xs font-medium text-primary">{label}</span>)}
      </div>}
    </div>
    {section === "users" && <form key={JSON.stringify(filters)} method="get" className={formClass}>
      <FilterSelect name="time" label="Zaman" value={filters.time} options={[["all", "Tümü"], ["7", "Son 7 gün"], ["30", "Son 30 gün"], ["90", "Son 90 gün"]]} />
      <FilterSelect name="role" label="Rol" value={filters.role} options={[["", "Tüm roller"], ...roleOptions]} />
      {canSeeBilling && <FilterSelect name="plan" label="Plan" value={filters.plan} options={[["", "Tüm planlar"], ...Object.entries(planLabels)]} />}
      <FilterSelect name="company" label="Firma durumu" value={filters.company} options={[["", "Tümü"], ...Object.entries(companyLabels)]} />
      <button className={submitClass}>Filtrele</button>
      <Link href="/admin/users" className={resetClass}>Temizle</Link>
    </form>}
    {section === "requests" && <form key={JSON.stringify(filters)} method="get" className={formClass}>
      <label className="grid gap-1 text-xs text-muted-foreground">Talep numarası
        <input name="requestNumber" defaultValue={filters.requestNumber} inputMode="numeric" placeholder="TLP-REQ-000001"
          className="w-48 rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground" />
      </label>
      <button className={submitClass}>Ara</button>
      <Link href="/admin/requests" className={resetClass}>Temizle</Link>
    </form>}
    {invalidNumber && <p role="alert" className="mt-4 text-sm text-rose-700">Geçerli bir talep numarası girin. Örneğin TLP-REQ-000001 veya 1.</p>}
    <div className="mt-8 overflow-x-auto rounded-xl border border-border bg-card p-2">
      {rows.length ? <Table className="w-full min-w-[760px] text-left text-sm">
        <TableHeader className="text-xs uppercase tracking-[.12em] text-muted-foreground">
          <TableRow>{columns.map(key => <TableHead key={key} className="px-4 py-4 font-semibold">{columnLabels[key] ?? key}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-border">
          {rows.map(row => <TableRow key={String(row.id)} className="hover:bg-accent">
            {columns.map(key => <TableCell key={key} className="px-4 py-4 text-muted-foreground">{displayCell(row, key)}</TableCell>)}
          </TableRow>)}
        </TableBody>
      </Table> : <p className="px-4 py-8 text-sm text-muted-foreground">Kayıt bulunamadı.</p>}
    </div>
    {(filters.page > 1 || data.length > pageSize) && <nav aria-label="Liste sayfaları" className="mt-5 flex items-center gap-4 text-sm">
      {filters.page > 1 && <Link prefetch={false} className="text-primary hover:underline" href={pageHref(filters.page - 1)}>Önceki sayfa</Link>}
      <span aria-current="page">{filters.page}. sayfa</span>
      {data.length > pageSize && <Link prefetch={false} className="text-primary hover:underline" href={pageHref(filters.page + 1)}>Sonraki sayfa</Link>}
    </nav>}
  </AdminShell>;
}

const notificationLabels: Record<string, string> = {
  GENERAL: "Genel", REQUEST_PUBLISHED: "Talep yayımlandı", NEW_REQUEST_MATCH: "Yeni talep eşleşmesi",
  NEW_OFFER: "Yeni teklif", OFFER_VIEWED: "Teklif görüntülendi", OFFER_ACCEPTED: "Teklif kabul edildi",
  OFFER_REJECTED: "Teklif reddedildi", OFFER_NEGOTIATE: "Pazarlık", COUNTER_OFFER_RECEIVED: "Karşı teklif geldi",
  COUNTER_OFFER_ACCEPTED: "Karşı teklif kabul edildi", COUNTER_OFFER_REJECTED: "Karşı teklif reddedildi",
  DEAL_COMPLETION_REQUESTED: "Tamamlama isteği", DEAL_COMPLETED: "İş tamamlandı", DEAL_REVIEW_RECEIVED: "Değerlendirme geldi",
  NEW_MESSAGE: "Yeni mesaj", COMPANY_INVITATION: "Firma daveti", COMPANY_MEMBER_JOINED: "Firmaya üye katıldı",
};
const columnLabels: Record<string, string> = { id: "Kimlik", requestNumber: "Talep no", name: "Ad soyad", email: "E-posta", membership: "Üyelik no", role: "Rol", plan: "Plan", status: "Durum", created: "Oluşturulma tarihi", company: "Firma", title: "Başlık", category: "Kategori", owner: "Sahip", offers: "Teklif sayısı", request: "Talep", amount: "Tutar", submittedBy: "Teklifi veren", seats: "Koltuk sayısı", type: "Tür", recipient: "Alıcı", read: "Okunma durumu", visibility: "Yayın durumu", dedupe: "Eşleştirme anahtarı", entity: "Kanonik kimlik", entityType: "Varlık türü", curationStatus: "Kürasyon", confidence: "Güven", decision: "Karar kaydı" };
const roleLabels: Record<string, string> = { USER: "Kullanıcı", SUPPORT: "Destek", MODERATOR: "Moderatör", ANALYST: "Analist", ADMIN: "Admin", SUPER_ADMIN: "Super admin" };
const planLabels: Record<string, string> = { STANDARD: "Bireysel", PREMIUM: "Premium", PROFESSIONAL: "Profesyonel", CORPORATE: "Kurumsal" };
const companyLabels: Record<string, string> = { active: "Aktif firmaya bağlı", past: "Geçmiş firma bağlantısı", none: "Firma bağlantısı yok" };
const statusLabels: Record<string, string> = { DRAFT: "Taslak", PUBLISHED: "Yayında", RECEIVING_OFFERS: "Teklif alıyor", OFFER_SELECTED: "Teklif seçildi", COMPLETED: "Tamamlandı", CANCELLED: "İptal edildi", EXPIRED: "Süresi doldu", ACTIVE: "Aktif", INACTIVE: "Pasif", PENDING_REVIEW: "İnceleme bekliyor", IN_PROGRESS: "Devam ediyor", PENDING_VERIFICATION: "Doğrulama bekliyor", SUSPENDED: "Askıya alındı", REJECTED: "Reddedildi", DELETED: "Silindi" };

function FilterSelect({ name, label, value, options }: { name: string; label: string; value: string; options: string[][] }) { return <label className="grid gap-1 text-xs text-muted-foreground">{label}<select name={name} defaultValue={value} className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground">{options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}</select></label>; }

async function loadRows(section: Section, role: PlatformRole, permissions: AdminPermission[], filters: UserFilters): Promise<Record<string, unknown>[]> {
  const sensitive = permissions.includes("sensitive.view");
  const canViewOffers = permissions.includes("offers.view");
  const billing = permissions.includes("billing.view");
  const page = {
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
    skip: (filters.page - 1) * pageSize, take: pageSize + 1,
  };
  if (section === "users") {
    const since = filters.time !== "all" ? new Date(Date.now() - Number(filters.time) * 86_400_000) : undefined;
    const where = { deletedAt: null, ...(filters.role ? { platformRole: filters.role } : role !== "SUPER_ADMIN" ? { platformRole: { not: "SUPER_ADMIN" } } : {}), ...(filters.plan ? { planTier: filters.plan } : {}), ...(since ? { createdAt: { gte: since } } : {}), ...(filters.company === "active" ? { companyMemberships: { some: { status: "ACTIVE", company: { deletedAt: null } } } } : {}), ...(filters.company === "past" ? { OR: [{ companyMemberships: { some: { company: { status: { not: "ACTIVE" } } } } }, { ownedCompanies: { some: { status: { not: "ACTIVE" } } } }] } : {}), ...(filters.company === "none" ? { companyMemberships: { none: {} }, ownedCompanies: { none: {} } } : {}) } as never;
    const rows = await prisma.user.findMany({ where, ...page, select: { id: true, name: true, email: true, membershipNumber: true, platformRole: true, planTier: true, status: true, createdAt: true, companyMemberships: { where: { company: { deletedAt: null } }, take: 1, select: { company: { select: { id: true, name: true, status: true } } } }, ownedCompanies: { where: { deletedAt: null }, take: 1, select: { id: true, name: true, status: true } } } });
    return rows.map((row) => { const company = row.companyMemberships[0]?.company ?? row.ownedCompanies[0] ?? null; return { id: row.id, name: row.name, email: sensitive ? row.email : maskEmail(row.email), membership: sensitive ? row.membershipNumber : `***${row.membershipNumber.slice(-4)}`, companyId: company?.id ?? null, role: roleLabels[row.platformRole], plan: company ? { tier: billing ? planLabels[row.planTier] : "Gizli", companyId: company.id, companyName: sensitive ? company.name : `Firma #${company.id.slice(-6)}`, companyStatus: company.status === "ACTIVE" ? "Aktif firma" : "Pasif firma" } : billing ? planLabels[row.planTier] : "Gizli", status: row.status, created: row.createdAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) }; });
  }
  if (section === "companies") { const rows = await prisma.company.findMany({ where: { deletedAt: null }, ...page, select: { id: true, name: true, status: true, planTier: true, createdAt: true, _count: { select: { members: true } } } }); return rows.map((row) => ({ id: row.id, company: { id: row.id, name: sensitive ? row.name : `Firma #${row.id.slice(-6)}` }, status: row.status, plan: billing ? planLabels[row.planTier] : "Gizli", seats: row._count.members, created: row.createdAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) })); }
  if (section === "requests") {
    const requestNumber = parseRequestNumber(filters.requestNumber);
    const query = { where: { deletedAt: null, ...(requestNumber ? { requestNumber } : {}) }, ...page };
    const select = {
      id: true, requestNumber: true, status: true, offerCount: true, createdAt: true,
      isModerationHidden: true, categoryPausedAt: true, expiresAt: true, publishedAt: true,
      category: { select: { name: true, isActive: true } },
    } as const;
    const offerPage = { orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }], take: 51 };
    const offerSelect = { id: true, amount: true, currency: true, status: true, createdAt: true } as const;
    const date = (value: Date) => value.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" });
    const dateTime = (value: Date) => value.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
    type Row = Prisma.RequestGetPayload<{ select: typeof select }>;
    type OfferRow = Prisma.OfferGetPayload<{ select: typeof offerSelect }>;
    const summary = (row: Row, title = `Talep #${row.id.slice(-6)}`, owner: string | null = "Gizli") => ({
      id: row.id, requestNumber: row.requestNumber, title, category: row.category.name, owner,
      status: row.status, visibility: requestPublicationState(row).isPublished ? "Yayında" : "Yayında değil",
    });
    const offerSummary = (item: OfferRow) => ({
      id: item.id, amount: `${item.amount.toString()} ${item.currency}`, status: item.status, createdAt: date(item.createdAt),
    });
    if (!canViewOffers) {
      const rows = await prisma.request.findMany({ ...query, select: { ...select, offers: false, title: false } });
      return rows.map(row => ({ ...summary(row), offers: row.offerCount, created: date(row.createdAt) }));
    }
    if (!sensitive) {
      const rows = await prisma.request.findMany({ ...query, select: { ...select, offers: { ...offerPage, select: offerSelect } } });
      return rows.map(row => ({
        ...summary(row), created: date(row.createdAt),
        offers: row.offers.map(item => ({
          ...offerSummary(item), title: `Teklif #${item.id.slice(-6)}`, submittedBy: null, negotiations: [], conversation: null,
        })),
      }));
    }
    const person = { name: true, email: true } as const;
    const rows = await prisma.request.findMany({
      ...query,
      select: {
        ...select, title: true, createdBy: { select: person },
        offers: { ...offerPage, select: {
          ...offerSelect, title: true, submittedBy: { select: { ...person, id: true, platformRole: true, deletedAt: true } },
          negotiations: { orderBy: { createdAt: "asc" }, select: {
            ...offerSelect, proposedBySide: true, respondedAt: true, proposedBy: { select: person },
          } },
          conversation: { select: { messages: { orderBy: { createdAt: "asc" }, select: {
            id: true, content: true, createdAt: true, senderUser: { select: person },
          } } } },
        } },
      },
    });
    return rows.map(row => ({
      ...summary(row, row.title, row.createdBy.name ?? row.createdBy.email), created: date(row.createdAt),
      offers: row.offers.map(item => ({
        ...offerSummary(item), title: item.title,
        submittedBy: !item.submittedBy.deletedAt && (role === "SUPER_ADMIN" || item.submittedBy.platformRole !== "SUPER_ADMIN")
          ? { id: item.submittedBy.id, name: item.submittedBy.name, email: item.submittedBy.email } : null,
        negotiations: item.negotiations.map(entry => ({
          id: entry.id, amount: `${entry.amount.toString()} ${entry.currency}`, status: entry.status,
          proposedBySide: entry.proposedBySide, createdAt: dateTime(entry.createdAt),
          respondedAt: entry.respondedAt ? dateTime(entry.respondedAt) : null, proposedBy: entry.proposedBy,
        })),
        conversation: item.conversation && { messages: item.conversation.messages.map(message => ({
          id: message.id, content: message.content, createdAt: dateTime(message.createdAt), sender: message.senderUser,
        })) },
      })),
    }));
  }
  if (section === "notifications") {
    /**
     * BİLDİRİM DEBUG YÜZEYİ (RC, 2026-09-01). Operasyon "bildirim neden
     * gelmedi / iki kez mi gitti" sorusunu buradan cevaplar. Dedupe kimliği
     * teslim katmanının kendi kuralıdır (alıcı+talep+başlık) ve burada
     * YENİDEN yorumlanmaz, yalnız gösterilir. Alıcı e-postası sensitive.view
     * iznine bağlıdır; içerik gövdesi zaten kullanıcı mesajı değildir.
     */
    const rows = await prisma.notification.findMany({ ...page, select: { id: true, type: true, title: sensitive, status: true, requestId: sensitive, createdAt: true, user: { select: { email: true, name: true } } } });
    return rows.map((row) => ({ id: row.id, type: row.type, title: sensitive ? row.title : `Bildirim #${row.id.slice(-6)}`, recipient: sensitive ? (row.user?.email ?? "—") : maskEmail(row.user?.email ?? null), read: row.status === "READ" ? "Okundu" : row.status === "ARCHIVED" ? "Arşivlendi" : "Okunmadı", dedupe: sensitive ? `${(row.user?.email ?? "?").split("@")[0]}+${row.requestId?.slice(-6) ?? "-"}+${row.title.slice(0, 18)}` : "Gizli", created: row.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }) }));
  }
  if (section === "curation") {
    /**
     * VARLIK KÜRASYON SAĞLIĞI (RC, 2026-09-01). Kaynak canonical kayıt
     * defterinin KENDİSİDİR (domain-entities.ts) — ikinci liste yok, DB yok.
     * Karar kaydı sütunu Wave M sözleşmesini gösterir: statü onaylıysa
     * ref+tarih ZORUNLUDUR; eksikse bu satır operasyon için kırmızı bayraktır.
     */
    const { DOMAIN_ENTITIES } = await import("@/lib/catalog/domain-entities");
    return DOMAIN_ENTITIES.slice(page.skip, page.skip + page.take).map((e) => ({ id: e.canonicalId, entityType: e.entityType, title: e.label, category: e.domainCategoryId, curationStatus: e.provenance.verificationStatus, confidence: e.provenance.confidence, decision: e.provenance.verificationStatus === "CURATOR_APPROVED" ? `${e.provenance.curationDecisionRef ?? "EKSİK!"} · ${e.provenance.curationDecidedAt ?? "?"}` : "—" }));
  }
  return [];
}

function maskEmail(email: string | null) { if (!email) return "—"; const [name, domain] = email.split("@"); return `${name.slice(0, 2)}***@${domain ?? "***"}`; }
