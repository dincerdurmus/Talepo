import type { OfferStatus, Prisma } from "@/generated/prisma/client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import type { PlatformRole } from "@/lib/auth/platform-admin";
import { prisma } from "@/lib/prisma";
import { formatRequestNumber } from "@/lib/request-number";
import { canInspectCommerce } from "@/server/admin/content-visibility";

type Viewer = { name: string | null; platformRole: PlatformRole };
const pageSize = 30;
export const offerStatusLabels: Record<string, string> = {
  DRAFT: "Taslak", SUBMITTED: "Gönderildi", VIEWED: "Görüldü", ACCEPTED: "Kabul edildi",
  REJECTED: "Reddedildi", WITHDRAWN: "Geri çekildi", EXPIRED: "Süresi doldu",
};

type Filters = { q?: string; status?: string };

function filtersFor(query: Filters) {
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const status = typeof query.status === "string" && Object.hasOwn(offerStatusLabels, query.status)
    ? query.status as OfferStatus : undefined;
  return { q, status };
}

export function offerListHref(page = 1, query: Filters = {}) {
  const { q, status } = filtersFor(query);
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  return "/admin/offers" + (params.size ? "?" + params : "");
}

export function offerReviewHref(requestId: string, offerId: string, page = 1, query: Filters = {}) {
  const selected = encodeURIComponent(offerId);
  const from = page > 1 ? `&fromPage=${page}` : "";
  const filters = offerListHref(1, query).split("?")[1];
  return `/admin/requests/${encodeURIComponent(requestId)}?offer=${selected}${from}${filters ? "&" + filters : ""}#offer-${selected}`;
}

export function unavailableOffer(admin: Viewer) {
  return <AdminShell name={admin.name} role={admin.platformRole} title="Teklifler">
    <h1 className="text-2xl font-semibold">Teklif açılamadı</h1>
    <p className="my-4 text-muted-foreground">Teklif veya bağlı olduğu talep artık listede yok. Bağlantı da güncelliğini yitirmiş olabilir.</p>
    <Link prefetch={false} className="font-medium text-primary hover:underline" href="/admin/offers">Teklif listesine dön</Link>
  </AdminShell>;
}

// Called only after the section's role and MFA checks. Pending, hidden and expired
// requests remain reviewable. A deleted parent is unavailable on the detail page.
export async function adminOffers(admin: Viewer, pageParam?: string, query: Filters = {}) {
  const page = Math.min(100000, Math.max(1, Math.trunc(Number(pageParam)) || 1));
  const sensitive = canInspectCommerce(admin.platformRole);
  const { q, status } = filtersFor(query);
  const where: Prisma.OfferWhereInput = { request: { deletedAt: null } };
  if (status) where.status = status;
  if (q) {
    const number = Number(/^(?:TLP-REQ-)?(\d+)$/i.exec(q)?.[1]);
    const text = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    where.OR = [{ id: { endsWith: text.contains } }];
    if (Number.isInteger(number) && number > 0 && number <= 2147483647) where.OR.push({ request: { requestNumber: number } });
    if (sensitive) where.OR.push({ title: text }, { request: { title: text } }, { submittedBy: { name: text } }, { company: { name: text } });
  }
  const rows = await prisma.offer.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1, skip: (page - 1) * pageSize,
    select: {
      id: true, title: sensitive, amount: true, currency: true, status: true, createdAt: true,
      isModerationHidden: true,
      request: { select: { id: true, requestNumber: true, title: sensitive } },
      submittedBy: sensitive && { select: { name: true, email: true } },
    },
  });
  return <AdminShell name={admin.name} role={admin.platformRole} title="Teklifler">
    <h1 className="text-3xl font-semibold">Teklifler</h1>
    <p className="mt-2 text-sm text-muted-foreground">Teklifi ve bağlı talebi birlikte incelemek için bir kayıt seçin.</p>
    <form key={JSON.stringify([q,status])} method="get" action="/admin/offers" className="mt-5 flex flex-wrap items-center gap-2">
      <input type="search" name="q" aria-label="Teklif ara" defaultValue={q} maxLength={120} placeholder={sensitive ? "Talep no, başlık, firma veya satıcı" : "Talep no veya teklif kodu"}
        className="min-h-11 min-w-0 grow basis-64 rounded-lg border border-input bg-card px-3 text-sm" />
      <select name="status" aria-label="Teklif durumu" defaultValue={status ?? ""} className="min-h-11 rounded-lg border border-input bg-card px-3 text-sm">
        <option value="">Tüm durumlar</option>
        {Object.entries(offerStatusLabels).map(([value,name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <button className="min-h-11 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground">Ara</button>
      {(q || status) && <Link className="px-2 text-primary hover:underline" href="/admin/offers">Temizle</Link>}
    </form>
    <div className="mt-6 divide-y divide-border rounded-2xl border border-border bg-card">
      {!rows.length && <p className="p-6 text-muted-foreground">{q || status ? "Filtrelere uygun teklif bulunamadı." : page === 1 ? "Henüz teklif yok." : "Bu sayfada teklif bulunmuyor."}</p>}
      {rows.slice(0, pageSize).map(row => (
        <Link key={row.id} prefetch={false} href={offerReviewHref(row.request.id, row.id, page, query)}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-5 [overflow-wrap:anywhere] hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <div>
            <p className="text-xs text-muted-foreground">{formatRequestNumber(row.request.requestNumber)} · {row.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" })}</p>
            <h2 className="mt-1 font-semibold">{sensitive ? row.title?.trim() || "Başlıksız teklif" : `Teklif #${row.id.slice(-6)}`}</h2>
            {sensitive && <p className="mt-1 text-sm text-muted-foreground">{row.request.title} · {row.submittedBy?.name || row.submittedBy?.email}</p>}
          </div>
          <div className="flex flex-wrap gap-2 sm:block sm:text-right">
            <strong className="text-primary">{Number(row.amount.toString()).toLocaleString("tr-TR")} {row.currency}</strong>
            <p className="text-sm text-muted-foreground">{offerStatusLabels[row.status]}{row.isModerationHidden && " · Gizli"}</p>
          </div>
          <ChevronRight aria-hidden className="col-start-2 row-span-2 row-start-1 size-5 text-primary sm:col-start-3 sm:row-span-1"/>
        </Link>
      ))}
    </div>
    {(page > 1 || rows.length > pageSize) && <nav aria-label="Teklif sayfaları" className="mt-6 flex gap-5 text-primary">
      {page > 1 && <Link prefetch={false} href={offerListHref(page - 1, query)}>Önceki sayfa</Link>}
      {rows.length > pageSize && <Link prefetch={false} href={offerListHref(page + 1, query)}>Sonraki sayfa</Link>}
    </nav>}
  </AdminShell>;
}
