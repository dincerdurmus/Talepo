import Link from "next/link";
import { cache, Fragment } from "react";
import { ChevronRight } from "lucide-react";
import "./notifications.css";

import { InviteActions } from "@/components/panel/InviteActions";
import { ComplaintNotificationDialog } from "@/components/panel/ComplaintNotificationDialog";
import {
  MarkAllNotificationsReadButton,
  NotificationTopicSelect,
} from "@/components/panel/MarkAllNotificationsReadButton";
import { buildNotificationRowCopy } from "@/lib/notifications/notification-row-copy";
import {
  notificationIsUnread,
  unreadNotificationWhere,
} from "@/lib/notifications/unread";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";

import {
  notificationsHref, parseNotificationTopic, topicWhere,
} from "@/lib/notifications/topics";

const PAGE_SIZE = 50;
// Aynı sunucu isteği içinde gün sınırı değişse bile tüm başlıklar tutarlı kalsın.
const getRequestTime = cache(() => Date.now());
const timeZone = "Europe/Istanbul";
const calendarDay = new Intl.DateTimeFormat("tr-TR", {
  timeZone, day: "numeric", month: "long", year: "numeric",
});
const clock = new Intl.DateTimeFormat("tr-TR", {
  timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Yalnızca başlık ve talep adıyla aynı bilgiyi tekrarlayan standart metinleri
// kısalt. Fiyat, fotoğraf sayısı, tarih veya işlem içeren ayrıntılar korunur.
function listCopy(input: Parameters<typeof buildNotificationRowCopy>[0]) {
  const copy = buildNotificationRowCopy(input);
  if (!copy.context || !copy.detail) return copy;
  if (copy.title === "Talebinize yeni teklif geldi" && copy.detail === "yeni bir teklif gönderildi.") {
    return { ...copy, title: "Yeni teklif geldi", detail: null };
  }
  if (copy.title === "Yeni mesajınız var" && copy.detail === "sohbetinde yeni mesaj.") {
    return { ...copy, detail: null };
  }
  if (copy.title === "Talebiniz yayınlandı" && copy.detail === "başlıklı talebiniz başarıyla yayınlandı.") {
    return { ...copy, detail: null };
  }
  return copy;
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const sikayet = typeof params.sikayet === "string" ? params.sikayet : null;
  const sikayetBildirimi = typeof params.sikayetBildirimi === "string" ? params.sikayetBildirimi : null;
  const unreadOnly = params.filtre === "okunmamis";
  const topic = parseNotificationTopic(params.konu);
  const scoped = { ...topicWhere(topic), userId: user.id };
  const page = typeof params.sayfa === "string" && /^[1-9]\d{0,6}$/.test(params.sayfa)
    ? Number(params.sayfa)
    : 1;

  const [rows, pendingInvites, unreadCount, complaintCase, complaintNotice] = await Promise.all([
    prisma.notification.findMany({
      where: { ...scoped, ...(unreadOnly ? unreadNotificationWhere : {}) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
    }),
    topic ? [] : prisma.companyMember.findMany({
      where: {
        userId: user.id,
        status: "INVITED",
        company: {
          deletedAt: null,
          status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
        },
      },
      select: {
        companyId: true,
        company: { select: { id: true, name: true } },
      },
    }),
    prisma.notification.count({
      where: { ...scoped, ...unreadNotificationWhere },
    }),
    sikayet
      ? prisma.moderationCase.findFirst({
          where: { id: sikayet, reporterId: user.id, isComplaint: true },
          select: { complaintNumber: true, summary: true, details: true, status: true, resolutionNote: true, updatedAt: true },
        })
      : Promise.resolve(null),
    sikayetBildirimi
      ? prisma.notification.findFirst({
          where: { id: sikayetBildirimi, userId: user.id, title: "Şikayetiniz güncellendi" },
          select: { title: true, message: true, createdAt: true },
        })
      : Promise.resolve(null),
  ]);

  const hasMore = rows.length > PAGE_SIZE;
  const notifications = rows.slice(0, PAGE_SIZE);
  const pendingByCompany = new Map(
    pendingInvites.map((invite) => [invite.companyId, invite.company.name]),
  );
  const requestIds = [
    ...new Set(
      notifications
        .map((notification) => notification.requestId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const requestTitles = requestIds.length
    ? await prisma.request.findMany({
        where: { id: { in: requestIds } },
        select: { id: true, title: true },
      })
    : [];
  const requestTitleById = new Map(
    requestTitles.map((request) => [request.id, request.title]),
  );
  const missingTarget = params.hedef === "bulunamadi";
  const noComplaint = (sikayet || sikayetBildirimi) && !complaintCase && !complaintNotice;
  const now = getRequestTime();
  const today = calendarDay.format(now);
  const yesterday = calendarDay.format(now - 86_400_000);
  const days = notifications.map(({ createdAt }) => calendarDay.format(createdAt));

  return (
    <div className="tn-page">
      <header className="tn-header">
        <h1>Bildirimler</h1>
        <MarkAllNotificationsReadButton key={topic ?? "all"} topic={topic} unreadCount={unreadCount} />
      </header>
      {missingTarget ? (
        <p className="tn-note" role="status">
          Bu bildirimin hedefi artık yok veya açılamıyor. Bildirim okundu olarak
          işaretlendi.
        </p>
      ) : null}

      {noComplaint ? (
        <p className="tn-note" role="status">
          Bu şikâyet kaydı artık bu hesapta görüntülenemiyor.
        </p>
      ) : null}

      {(complaintCase || complaintNotice) ? (
        <ComplaintNotificationDialog
          complaint={complaintCase ? {
            complaintNumber: complaintCase.complaintNumber,
            summary: complaintCase.summary,
            details: complaintCase.details,
            status: complaintCase.status,
            resolutionNote: complaintCase.resolutionNote,
            updatedAt: complaintCase.updatedAt.toISOString(),
          } : null}
          notice={complaintNotice ? {
            title: complaintNotice.title,
            message: complaintNotice.message,
            createdAt: complaintNotice.createdAt.toISOString(),
          } : null}
        />
      ) : null}

      {pendingInvites.length > 0 && (
        <section aria-label="Bekleyen davetler">
          <h2 className="tn-day">Bekleyen davetler</h2>
          {pendingInvites.map(({ companyId, company }) => (
            <div key={companyId} className="tn-invite">
              <p className="tn-label">{company.name}</p>
              <p className="tn-sub">Ekibe davet edildiniz. Kabul ettiğinizde firmanın çalışma alanına geçersiniz.</p>
              <InviteActions companyId={companyId} companyName={company.name} />
            </div>
          ))}
        </section>
      )}
      <div className="tn-bar">
        <nav className="tn-tabs" aria-label="Bildirim filtresi">
          {[false, true].map((unread) => (
            <Link
              key={String(unread)}
              href={notificationsHref(topic, unread)}
              prefetch={false}
              aria-current={unread === unreadOnly ? "page" : undefined}
            >
              {unread ? <>Okunmamış <span>({unreadCount})</span></> : "Tümü"}
            </Link>
          ))}
        </nav>
        <NotificationTopicSelect topic={topic} unreadOnly={unreadOnly} />
      </div>
      {topic === "firsatlar" && (
        <p className="tn-note">
          Takip ettiğiniz aramaların bildirimlerini{" "}
          <Link href="/panel/takiplerim">Takiplerim</Link> sayfasından yönetebilirsiniz.
        </p>
      )}
      {!notifications.length ? (
        <section className="tn-empty">
          {topic || unreadOnly || page > 1 ? (
            <>
              <h2>{unreadOnly && !unreadCount ? "Okunmamış bildirim yok"
                : topic && page === 1 ? "Bu konuda henüz bildirim yok" : "Bu sayfada bildirim yok"}</h2>
              <Link href={notificationsHref(unreadOnly ? topic : null, false)}>
                {unreadOnly && topic ? "Bu konudaki tüm bildirimleri göster" : "Tüm bildirimleri göster"}
              </Link>
            </>
          ) : (
            <>
              <h2>Henüz bildirim yok</h2>
              <p>İlk talebinizi oluşturduğunuzda veya teklif aldığınızda bildirimler burada görünecek.</p>
              <Link href="/talep">Talep oluştur</Link>
            </>
          )}
        </section>
      ) : (
        <section className="tn-feed" aria-label="Bildirimler">
          {notifications.map((notification, index) => {
            const day = days[index];
            const isUnread = notificationIsUnread(notification.status);
            const isInvite = notification.type === "COMPANY_INVITATION";
            const inviteCompanyId = notification.companyId;
            const copy = listCopy({
              title: notification.title,
              message: notification.message,
              requestTitle: notification.requestId
                ? requestTitleById.get(notification.requestId) ?? null
                : null,
            });
            const rowContent = (
              <>
                <span className="tn-dot" aria-hidden />
                <div className="tn-body">
                  <p className="tn-label">
                    {copy.title}
                    {isUnread && <span className="sr-only"> Okunmadı</span>}
                  </p>
                  {copy.context && <p className="tn-sub">{copy.context}</p>}
                  {copy.detail && <p className="tn-sub">{copy.detail}</p>}
                  {isInvite && inviteCompanyId && pendingByCompany.has(inviteCompanyId) && (
                    <InviteActions companyId={inviteCompanyId} companyName={pendingByCompany.get(inviteCompanyId)} />
                  )}
                </div>
                <time dateTime={notification.createdAt.toISOString()}>
                  {clock.format(notification.createdAt)}
                </time>
                {!isInvite && <ChevronRight className="tn-arrow" size={17} strokeWidth={1.65} aria-hidden />}
              </>
            );
            return (
              <Fragment key={notification.id}>
                {days[index - 1] !== day && (
                  <h2 className="tn-day">{day === today ? "Bugün" : day === yesterday ? "Dün" : day}</h2>
                )}
                {isInvite ? (
                  <div className="tn-row" data-unread={isUnread}>{rowContent}</div>
                ) : (
                  <Link
                    className="tn-row"
                    data-unread={isUnread}
                    href={`/panel/bildirimler/r/${notification.id}`}
                    prefetch={false}
                  >
                    {rowContent}
                  </Link>
                )}
              </Fragment>
            );
          })}
        </section>
      )}
      {(page > 1 || hasMore) && (
        <nav aria-label="Bildirim sayfaları" className="tn-pages">
          {page > 1 && <Link href={notificationsHref(topic, unreadOnly, page - 1)}>Daha yeni</Link>}
          <span aria-current="page">{page}. sayfa</span>
          {hasMore && <Link href={notificationsHref(topic, unreadOnly, page + 1)}>Daha eski</Link>}
        </nav>
      )}
    </div>
  );
}
