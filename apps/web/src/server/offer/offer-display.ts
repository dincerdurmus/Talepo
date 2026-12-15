import { requestPublicationState, type RequestPublication } from "@/server/request/public-visibility";

// Deadlines may pass before a scheduled job runs. A cancelled deal also keeps its
// historical ACCEPTED offer in storage. Project both states for inboxes only.
export function offerDisplayState<T extends {
  status: string;
  validUntil: Date | null;
  request: RequestPublication;
}>(offer: T, now: Date) {
  const { status, ...rest } = offer;
  const request: T["request"] = offer.request;
  const publication = requestPublicationState(request, now);
  const cancelled = status === "ACCEPTED" && request.status === "CANCELLED";
  const active = status === "SUBMITTED" || status === "VIEWED";
  const closedReason = cancelled ? "İş karşılıklı olarak iptal edildi."
    : !active ? null
    : offer.validUntil && offer.validUntil <= now ? "Teklifin geçerlilik süresi doldu."
    : publication.status === "EXPIRED" ? "Talebin süresi doldu."
    : !publication.isPublished ? "Talep şu anda yayında değil." : null;
  return {
    ...rest,
    status: cancelled ? "CANCELLED" : closedReason ? "EXPIRED" : status,
    closedReason,
    request: { ...request, isPublished: publication.isPublished },
  };
}
