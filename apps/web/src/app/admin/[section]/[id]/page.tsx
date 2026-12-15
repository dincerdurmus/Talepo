import { offerReviewHref, unavailableOffer } from "@/components/admin/AdminOffers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/AdminShell";
import { prisma } from "@/lib/prisma";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";
import { CompanyMembersDrawer } from "@/components/admin/CompanyMembersDrawer";
import { CompanyOperationsPanel } from "@/components/admin/CompanyOperationsPanel";
import { CompanySeatAssignment } from "@/components/admin/CompanySeatAssignment";
import { UserDetailDrawer } from "@/components/admin/UserDetailDrawer";
import { adminRoleLabels } from "@/lib/admin-navigation";
import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";

const sections = ["users", "companies", "requests", "offers"] as const;
type Section = (typeof sections)[number];

export default async function AdminDetailPage({ params }: { params: Promise<{ section: string; id: string }> }) {
  const { section, id } = await params;
  if (!sections.includes(section as Section)) notFound();
  const sectionPermission = section === "users" ? "users.view" : section === "requests" ? "requests.view" : section === "offers" ? "offers.view" : "analytics.view";
  let admin;
  try { admin = await requirePlatformAdmin(sectionPermission); }
  catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  if (!hasAdminPermission(admin.platformRole, sectionPermission)) notFound();
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) {
    if (section === "offers") redirect("/admin");
    notFound();
  }
  if (section === "offers") {
    const offer = await prisma.offer.findFirst({
      where: { id, request: { deletedAt: null } }, select: { requestId: true },
    });
    if (!offer) return unavailableOffer(admin);
    redirect(offerReviewHref(offer.requestId, id));
  }
  // Requests have their own route with audited review and separate offer permissions.
  if (section === "requests") redirect(`/admin/requests/${encodeURIComponent(id)}`);
  const record = await getRecord(section as Section, id, admin.platformRole);
  if (!record) notFound();
  const members = section === "companies" && Array.isArray(record.members) ? record.members as Array<{ id: string; name: string | null; email: string | null; membershipNumber: string; role: string; status: string }> : [];
  const company = section === "companies" ? { id: String(record.id), name: String(record.name ?? "Firma"), status: String(record.status ?? "ACTIVE"), planTier: String(record.planTier ?? "STANDARD") } : null;
  const fields = Object.entries(record).filter(([key]) => key !== "members" && key !== "_count");
  return <AdminShell name={admin.name} role={admin.platformRole} title={company ? "Firma detayı" : "Kullanıcı detayı"}><Link href={`/admin/${section}`} className="text-sm text-primary hover:text-primary">← Listeye dön</Link><div className="mt-8 rounded-xl border border-border bg-card p-6"><p className="text-xs uppercase tracking-[.2em] text-amber-700">{company ? "Firma detayı" : "Kullanıcı detayı"}</p><h1 className="mt-2 text-3xl font-semibold">{String(record.title ?? record.name ?? record.id)}</h1><dl className="mt-8 grid gap-4 sm:grid-cols-2">{fields.map(([key, value]) => <div key={key} className="rounded-2xl border border-border bg-muted p-4"><dt className="text-xs uppercase tracking-[.12em] text-muted-foreground">{key === "name" && !company ? "Ad soyad" : fieldLabels[key] ?? key}</dt><dd className="mt-2 break-words text-sm text-foreground">{key === "seats" && members.length > 0 ? <CompanyMembersDrawer members={members}>{String(value)}</CompanyMembersDrawer> : key === "owner" && section === "companies" && typeof value === "object" && value !== null && "id" in value ? <UserDetailDrawer user={value as { id: string; name: string | null; email: string | null; membershipNumber: string }}>{String("name" in value && value.name ? value.name : "Firma sahibi")}</UserDetailDrawer> : formatValue(key, value)}</dd></div>)}</dl></div>{company && hasAdminPermission(admin.platformRole, "companies.manage") ? <CompanySeatAssignment companyId={company.id} /> : null}{company && hasAdminPermission(admin.platformRole, "billing.manage") ? <CompanyOperationsPanel company={company} /> : null}</AdminShell>;
}

const fieldLabels: Record<string, string> = { id: "Kimlik", name: "Firma adı", platformRole: "Rol", lastLoginAt: "Son giriş", legalName: "Yasal ad", status: "Durum", planTier: "Plan", email: "E-posta", phone: "Telefon", taxNumber: "Vergi numarası", taxOffice: "Vergi dairesi", country: "Ülke", city: "Şehir", district: "İlçe", neighborhood: "Mahalle", address: "Adres", createdAt: "Oluşturulma tarihi", seats: "Koltuk sayısı", requests: "Talep sayısı", offers: "Teklif sayısı", title: "Başlık", description: "Açıklama", offerCount: "Teklif sayısı", publishedAt: "Yayınlanma tarihi", owner: "Firma sahibi", category: "Kategori" };
function formatValue(key: string, value: unknown) { if (value === null || value === undefined) return "—"; if (key === "status") return ({ ACTIVE: "Aktif", DRAFT: "Taslak", PENDING_VERIFICATION: "Doğrulama bekliyor", REJECTED: "Reddedildi", SUSPENDED: "Askıya alındı", DELETED: "Silindi" } as Record<string, string>)[String(value)] ?? String(value); if (key === "planTier") return ({ STANDARD: "Bireysel", PREMIUM: "Premium", PROFESSIONAL: "Profesyonel", CORPORATE: "Kurumsal" } as Record<string, string>)[String(value)] ?? String(value); return String(value); }

async function getRecord(section: Section, id: string, role: PlatformRole): Promise<Record<string, unknown> | null> {
  const sensitive = hasAdminPermission(role, "sensitive.view");
  const billing = hasAdminPermission(role, "billing.view");
  const date = (value: Date) => value.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
  if (section === "users") {
    const user = await prisma.user.findUnique({
      where: { id, deletedAt: null, ...(role === "SUPER_ADMIN" ? {} : { platformRole: { not: "SUPER_ADMIN" as const } }) },
      select: { id: true, name: true, email: sensitive, platformRole: true, planTier: billing, status: true, createdAt: true, lastLoginAt: sensitive },
    });
    if (!user) return null;
    return {
      id: user.id, name: user.name, email: sensitive ? user.email : "Gizli",
      platformRole: adminRoleLabels[user.platformRole], planTier: billing ? user.planTier : "Gizli",
      status: user.status, createdAt: date(user.createdAt), lastLoginAt: sensitive ? user.lastLoginAt && date(user.lastLoginAt) : "Gizli",
    };
  }
  if (section !== "companies") return null;
  const common = {
    id: true, status: true, planTier: billing, createdAt: true,
    _count: { select: { members: true, requests: true, offers: true } },
  } as const;
  if (!sensitive) {
    const company = await prisma.company.findUnique({
      where: { id, deletedAt: null }, select: { ...common, email: false, legalName: false, members: false },
    });
    if (!company) return null;
    return {
      id: company.id, name: `Firma #${company.id.slice(-6)}`, status: company.status,
      planTier: billing ? company.planTier : "Gizli", createdAt: date(company.createdAt), owner: "Gizli",
      seats: company._count.members, requests: company._count.requests, offers: company._count.offers,
    };
  }
  const profile = { id: true, name: true, email: true, membershipNumber: true, platformRole: true, deletedAt: true } as const;
  const company = await prisma.company.findUnique({
    where: { id, deletedAt: null },
    select: {
      ...common, name: true,
      legalName: true, email: true, phone: true, taxNumber: true, taxOffice: true,
      country: true, city: true, district: true, neighborhood: true, address: true,
      createdBy: { select: profile },
      members: { orderBy: { joinedAt: "desc" }, select: { role: true, status: true, user: { select: profile } } },
    },
  });
  if (!company) return null;
  const { createdBy, members, _count, ...details } = company;
  const canLink = (user: { deletedAt: Date | null; platformRole: PlatformRole }) =>
    !user.deletedAt && (role === "SUPER_ADMIN" || user.platformRole !== "SUPER_ADMIN");
  return {
    ...details, createdAt: date(company.createdAt),
    planTier: billing ? company.planTier : "Gizli",
    owner: canLink(createdBy) ? { id: createdBy.id, name: createdBy.name, email: createdBy.email, membershipNumber: createdBy.membershipNumber } : "Gizli",
    seats: _count.members, requests: _count.requests, offers: _count.offers,
    members: members.filter(({ user }) => canLink(user)).map(({ user, role, status }) => ({
      id: user.id, name: user.name, email: user.email, membershipNumber: user.membershipNumber, role, status,
    })),
  };
}
