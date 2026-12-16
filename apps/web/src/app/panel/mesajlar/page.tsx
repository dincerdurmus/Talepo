import { formatImageMessagePreview } from "@/lib/message/attachment-group";
import { prisma } from "@/lib/prisma";
import { getMessagingContext } from "./context";
import { MessageInbox, type InboxRow } from "./MessageInbox";

const zone = { timeZone: "Europe/Istanbul" };
const day = new Intl.DateTimeFormat("en-CA", { ...zone, dateStyle: "short" });
const date = new Intl.DateTimeFormat("tr-TR", { ...zone, day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("tr-TR", { ...zone, hour: "2-digit", minute: "2-digit" });

export default async function MessagesPage() {
  const { user, workspace, now } = await getMessagingContext();
  const conversations = await prisma.conversationParticipant.findMany({
    where: {
      leftAt: null,
      OR: [
        { userId: user.id },
        ...(workspace ? [{ companyId: workspace.companyId }] : []),
      ],
      ...(workspace && {
        conversation: { offer: { OR: [
          { companyId: workspace.companyId },
          { request: { createdById: user.id, companyId: workspace.companyId } },
        ] } },
      }),
    },
    orderBy: [{ conversation: { lastMessageAt: { sort: "desc", nulls: "last" } } }, { conversationId: "asc" }],
    select: {
      lastReadAt: true,
      conversation: {
        select: {
          id: true, title: true, lastMessageAt: true, status: true,
          offer: {
            select: {
              companyId: true, submittedById: true, status: true,
              request: { select: {
                title: true, city: true, district: true, createdById: true,
                createdBy: { select: { name: true } },
              } },
              company: { select: { name: true } },
              submittedBy: { select: { name: true } },
            },
          },
          messages: {
            orderBy: { createdAt: "desc" }, take: 1,
            select: {
              type: true, senderUserId: true, content: true, fileName: true,
              senderUser: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  // Bir kullanıcı hem kendi adına hem firma adına katılmış olabilir.
  const byId = new Map<string, (typeof conversations)[number]>();
  for (const item of conversations) {
    const previous = byId.get(item.conversation.id);
    if (!previous || (item.lastReadAt?.getTime() ?? 0) > (previous.lastReadAt?.getTime() ?? 0)) {
      byId.set(item.conversation.id, item);
    }
  }

  const today = day.format(now);
  const yesterday = day.format(now - 86_400_000);
  const rows: InboxRow[] = Array.from(byId.values(), ({ conversation, lastReadAt }) => {
    const { offer, lastMessageAt } = conversation;
    const request = offer.request;
    const lastMessage = conversation.messages[0];
    const supplier = conversation.offer.request.createdById !== user.id &&
      (conversation.offer.submittedById === user.id || (workspace && offer.companyId === workspace.companyId));
    const accepted = conversation.offer.status === "ACCEPTED";
    const buyerLabel = accepted ? request.createdBy?.name?.trim() || "Alıcı" : "Alıcı";
    const person = supplier ? buyerLabel : offer.company?.name || offer.submittedBy.name || "Firma";
    const sender = supplier && lastMessage?.senderUserId === request.createdById
      ? buyerLabel : lastMessage?.senderUser?.name;
    const prefix = lastMessage?.senderUserId === user.id ? "Siz: "
      : sender && sender !== person ? `${sender}: ` : "";
    const preview = !lastMessage ? "Henüz mesaj yok"
      : lastMessage.type === "SYSTEM" ? lastMessage.content
      : prefix + (lastMessage.type === "IMAGE"
        ? formatImageMessagePreview(lastMessage.fileName, lastMessage.content)
        : lastMessage.content ?? lastMessage.fileName ?? "Dosya");
    const title = request.title || conversation.title || "Talep";
    const place = request.district || request.city;
    const stamp = lastMessageAt && day.format(lastMessageAt);
    const group = stamp === today ? "Bugün" : stamp === yesterday ? "Dün" : "Daha önce";
    const time = !lastMessageAt ? "" : group === "Daha önce" ? date.format(lastMessageAt) : clock.format(lastMessageAt);
    return {
      id: conversation.id, person, subject: place ? `${title} · ${place}` : title,
      preview: (preview || "Sistem mesajı").slice(0, 160),
      unread: Boolean(lastMessageAt && (!lastReadAt || lastReadAt < lastMessageAt)),
      status: conversation.status === "CLOSED" ? "Yazışma kapalı · Salt okunur" : accepted ? ""
        : ["SUBMITTED", "VIEWED"].includes(offer.status) ? "Teklif beklemede" : "Salt okunur",
      iso: lastMessageAt?.toISOString() ?? "", group, time, shortDate: group === "Dün" ? group : time,
    };
  });
  const unreadCount = rows.filter((row) => row.unread).length;
  const summary = unreadCount ? `${unreadCount} yazışmada yeni gelişme var.`
    : rows.length ? "Tüm yazışmalar güncel." : "Henüz bir yazışma yok.";
  return <MessageInbox rows={rows} company={workspace?.companyName} summary={summary} unreadCount={unreadCount} />;
}
