import { offerListHref, offerStatusLabels, unavailableOffer } from "@/components/admin/AdminOffers";
import { MY_REQUEST_STATUS_LABEL } from "@/lib/panel/my-requests-surface";
import { Review } from "./Review";
import { canInspectCommerce } from "@/server/admin/content-visibility";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { AdminShell } from "@/components/admin/AdminShell";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import { requestPublicationState } from "@/server/request/public-visibility";
import { prisma } from "@/lib/prisma";
import { formatRequestNumber } from "@/lib/request-number";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { verifySupportRequestAccessToken } from "@/server/admin/support-request-access";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

type SummaryProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ supportAccess?: string; page?: string; offer?: string | string[]; result?: string; fromPage?: string; q?: string; status?: string }>;
};

export default async function RequestSummary({ params, searchParams }: SummaryProps) {
  const { id } = await params;
  const { supportAccess, page, offer, result, fromPage, q, status } = await searchParams;
  let admin;
  try {
    admin = await requirePlatformAdmin(offer !== undefined ? "offers.view" : "admin.view");
  } catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) notFound();
  if (!hasAdminPermission(admin.platformRole, "requests.view") && !verifySupportRequestAccessToken(supportAccess, admin.id, id)) notFound();
  const canViewOffers = hasAdminPermission(admin.platformRole, "offers.view");
  if (offer !== undefined) {
    if (!canViewOffers) notFound();
    if (typeof offer !== "string" || !offer.trim()) return unavailableOffer(admin);
  }
  const sensitive = canInspectCommerce(admin.platformRole);
  const currentPage = Math.min(100000, Math.max(1, Math.trunc(Number(page)) || 1));
  const path = "/admin/requests/" + encodeURIComponent(id);
  const request = await prisma.request.findFirst({
    where: { id, deletedAt: null, ...(offer ? { offers: { some: { id: offer } } } : {}) },
    select: {
      id: true, requestNumber: true, title: sensitive, status: true, createdAt: true, offerCount: true,
      publishedAt: true, expiresAt: true, categoryPausedAt: true, isModerationHidden: true,
      category: { select: { name: true, isActive: true } },
      offers: canViewOffers && !sensitive && {
        where: offer ? { id: offer } : {}, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: offer ? 1 : 51, skip: offer ? 0 : (currentPage - 1) * 50,
        select: { id: true, amount: true, currency: true, status: true, createdAt: true },
      },
    },
  });
  if (!request) {
    if (offer) return unavailableOffer(admin);
    notFound();
  }
  const publication = requestPublicationState(request);
  const sourcePage = Math.min(100000, Math.trunc(Number(fromPage)) || 1);
  return <AdminShell activePath={offer ? "/admin/offers" : undefined} name={admin.name} role={admin.platformRole} title={offer ? "Teklif detayı" : "Talep özeti"}>
    <Link prefetch={false} href={offer ? offerListHref(sourcePage, { q, status }) : "/admin/requests"} className="text-sm text-primary hover:underline">
      {offer ? "← Tekliflere dön" : "← Taleplere dön"}
    </Link>
    <p className="mt-6 text-sm text-muted-foreground">{formatRequestNumber(request.requestNumber)}</p>
    <h1 className="mt-2 text-2xl font-semibold [overflow-wrap:anywhere]">{sensitive ? request.title : "Talep özeti"}</h1>
    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat label="Kategori" value={request.category.name} />
      <Stat label="Talep durumu" value={publication.label ?? MY_REQUEST_STATUS_LABEL[publication.status] ?? publication.status} />
      <Stat label="Teklif sayısı" value={String(request.offerCount)} />
      <Stat label="Tarih" value={request.createdAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })} />
    </div>
    {sensitive ? <Review id={id} page={page} offer={offer} result={result}/> : canViewOffers &&
      <section className="mt-8">
        <h2 className="text-xl font-semibold">Anonim teklif özeti</h2>
        <div className="mt-4 grid gap-3">
          {request.offers.length ? request.offers.slice(0, 50).map((item) => (
            <div key={item.id} id={"offer-" + item.id} className="scroll-mt-20 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-semibold">Teklif #{item.id.slice(-6)}</span>
                <span className="text-lg font-semibold text-primary">{item.amount.toString()} {item.currency}</span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{offerStatusLabels[item.status]} · {item.createdAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>
            </div>
          )) : <p>Bu talep için teklif bulunmuyor.</p>}
        </div>
        <div className="mt-5 flex gap-4 text-sm text-primary">
          {offer && <Link href={path}>Tüm teklifleri göster</Link>}
          {!offer && currentPage > 1 && <Link href={path + "?page=" + (currentPage - 1)}>Önceki teklifler</Link>}
          {!offer && request.offers.length > 50 && <Link href={path + "?page=" + (currentPage + 1)}>Sonraki teklifler</Link>}
        </div>
      </section>}
  </AdminShell>;
}

function Stat({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-2 text-sm font-semibold">{value}</p></div>; }
