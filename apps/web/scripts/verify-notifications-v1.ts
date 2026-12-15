/**
 * Notifications V1.1 — click contract + mark-all-read.
 * Run: npx tsx scripts/verify-notifications-v1.ts
 */
import { readFileSync } from "node:fs";
import { notificationsHref, parseNotificationTopic, topicWhere } from "../src/lib/notifications/topics";
import { requestExtensionState } from "../src/server/request/public-visibility";
import { join } from "node:path";

import {
  NOTIFICATION_MISSING_TARGET_HREF,
  deriveNotificationPath,
  resolveNotificationDestination,
  sanitizePanelActionUrl,
} from "../src/lib/notifications/destination";
import {
  NOTIFICATION_UNREAD_STATUS,
  notificationIsUnread,
  unreadNotificationWhere,
} from "../src/lib/notifications/unread";

let pass = 0;
let fail = 0;
const errors: string[] = [];

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${name}`);
  } else {
    fail += 1;
    const msg = detail ? `${name}: ${detail}` : name;
    errors.push(msg);
    console.log(`FAIL — ${msg}`);
  }
}

check("filter preserves unread and page", notificationsHref("mesajlar", true, 2) === "/panel/bildirimler?konu=mesajlar&filtre=okunmamis&sayfa=2");
check("filter accepts only known topics", parseNotificationTopic("sure") === "sure"
  && ["__proto__", "constructor", "all", ["mesajlar"]].every((value) => parseNotificationTopic(value) === null));
check("message and expiry filters are disjoint", topicWhere("mesajlar").type === "NEW_MESSAGE" && topicWhere("sure").type === "GENERAL");
check("match filter includes saved alerts", topicWhere("firsatlar").OR?.length === 2);

const now = new Date("2026-02-28T10:00:00Z");
const expired = { status: "EXPIRED", publishedAt: new Date("2026-01-28T10:00:00Z"), expiresAt: now };
check("persisted expiry permits manual renewal with a calendar month", requestExtensionState(expired, now).nextExpiresAt?.toISOString() === "2026-03-28T10:00:00.000Z");
check("expiry cannot revive non-public requests", [
  { publishedAt: null }, { isModerationHidden: true }, { categoryPausedAt: now }, { deletedAt: now },
  { category: { isActive: false } }, { status: "DRAFT" }, { status: "PENDING_REVIEW" },
  { status: "CANCELLED" }, { status: "COMPLETED" }, { status: "IN_PROGRESS" }, { status: "OFFER_SELECTED" },
].every((patch) => !requestExtensionState({ ...expired, ...patch }, now).canExtend));

const root = join(__dirname, "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

console.log("\n=== DESTINATION CONTRACT ===\n");
{
  check(
    "request published uses taleplerim",
    deriveNotificationPath({
      type: "REQUEST_PUBLISHED",
      actionUrl: null,
      requestId: "req1",
      offerId: null,
      companyId: null,
    }) === "/panel/taleplerim/req1",
  );
  check(
    "match uses supplier talepler",
    deriveNotificationPath({
      type: "NEW_REQUEST_MATCH",
      actionUrl: null,
      requestId: "req1",
      offerId: null,
      companyId: null,
    }) === "/panel/talepler/req1",
  );
  check(
    "new offer uses gelen teklifler",
    deriveNotificationPath({
      type: "NEW_OFFER",
      actionUrl: null,
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/gelen-teklifler",
  );
  check(
    "counter received fallback stays in panel",
    deriveNotificationPath({
      type: "COUNTER_OFFER_RECEIVED",
      actionUrl: null,
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) == null,
  );
  check(
    "counter received missing actionUrl stays on bildirimler",
    resolveNotificationDestination({
      type: "COUNTER_OFFER_RECEIVED",
      actionUrl: null,
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/bildirimler",
  );
  check(
    "counter offer deep link with query is kept",
    resolveNotificationDestination({
      type: "COUNTER_OFFER_RECEIVED",
      actionUrl: "/panel/teklifler?teklif=off1&tur=neg1",
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/teklifler?teklif=off1&tur=neg1",
  );
  check(
    "counter actionUrl wins over fallback",
    resolveNotificationDestination({
      type: "COUNTER_OFFER_RECEIVED",
      actionUrl: "/panel/gelen-teklifler",
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/gelen-teklifler",
  );
  check(
    "counter accepted conversation url allowed",
    resolveNotificationDestination({
      type: "COUNTER_OFFER_ACCEPTED",
      actionUrl: "/panel/mesajlar/conv1",
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/mesajlar/conv1",
  );
  check(
    "deal completed conversation url allowed",
    resolveNotificationDestination({
      type: "DEAL_COMPLETED",
      actionUrl: "/panel/mesajlar/conv1",
      requestId: "req1",
      offerId: "off1",
      companyId: null,
    }) === "/panel/mesajlar/conv1",
  );
  check(
    "valid actionUrl wins",
    resolveNotificationDestination({
      type: "REQUEST_PUBLISHED",
      actionUrl: "/panel/taleplerim/abc",
      requestId: "other",
      offerId: null,
      companyId: null,
    }) === "/panel/taleplerim/abc",
  );
  check(
    "open redirect rejected",
    sanitizePanelActionUrl("https://evil.example/phish") === null,
  );
  check(
    "protocol-relative rejected",
    sanitizePanelActionUrl("//evil.example/x") === null,
  );
  check(
    "undefined id rejected",
    sanitizePanelActionUrl("/panel/taleplerim/undefined") === null,
  );
  check(
    "legacy taleplerim path normalized",
    sanitizePanelActionUrl("taleplerim/abc") === "/panel/taleplerim/abc",
  );
  check(
    "same-origin absolute extracted",
    sanitizePanelActionUrl("https://talepo.local/panel/teklifler") ===
      "/panel/teklifler",
  );
  check(
    "malformed falls back to derived",
    resolveNotificationDestination({
      type: "REQUEST_PUBLISHED",
      actionUrl: "/panel/taleplerim/undefined",
      requestId: "req9",
      offerId: null,
      companyId: null,
    }) === "/panel/taleplerim/req9",
  );
  check(
    "missing target href",
    NOTIFICATION_MISSING_TARGET_HREF.includes("hedef=bulunamadi"),
  );
}

console.log("\n=== UNREAD AUTHORITY ===\n");
{
  check("canonical status UNREAD", NOTIFICATION_UNREAD_STATUS === "UNREAD");
  check("unread helper true", notificationIsUnread("UNREAD"));
  check("read helper false", !notificationIsUnread("READ"));
  check("where uses status", unreadNotificationWhere.status === "UNREAD");
}

console.log("\n=== SOURCE ===\n");
{
  const redirect = read("src/app/panel/bildirimler/r/[id]/page.tsx");
  check("new offer verifies ownership and focuses the correct offer",
    redirect.includes("loadBuyerIncomingOfferById(userId, notice.offerId)") &&
    redirect.includes("buildIncomingRequestWorkspacePath({ requestId: offer.requestId, teklif: offer.id })"));
  check("stale conversation stops before a 404", redirect.includes("conversationId, leftAt: null") &&
    redirect.includes("participant ? destination : NOTIFICATION_MISSING_TARGET_HREF"));
  const list = read("src/app/panel/bildirimler/page.tsx");
  const mark = read("src/server/notifications/mark-notifications-read.ts");
  const api = read("src/app/api/notifications/read-all/route.ts");
  const button = read("src/components/panel/MarkAllNotificationsReadButton.tsx");
  const createReq = read("src/server/request/create-request.ts");
  const distribute = read("src/server/request/distribute-request.ts");
  const offer = read("src/server/offer/offer-service.ts");
  const alerts = read("src/lib/monetization/preference-criteria.ts");
  const panelData = read("src/lib/panel/get-panel-data.ts");
  const home = read("src/app/panel/page.tsx");
  const sayfamData = read("src/lib/panel/sayfam-home-data.ts");
  const requestDetail = read("src/app/panel/taleplerim/[id]/page.tsx");
  const panelShell = read("src/components/panel/PanelShell.tsx");

  check(
    "click uses notification id then actionUrl",
    redirect.includes("where: { id, userId: user.id }") &&
      redirect.includes("resolveNotificationDestination"),
  );
  check(
    "redirect never uses notification.id as request id",
    !redirect.includes("taleplerim/${id}") &&
      !redirect.includes("taleplerim/${notification.id}"),
  );
  check(
    "owned request existence checked before taleplerim",
    redirect.includes("parseOwnedRequestDetailPath") &&
      redirect.includes("createdById: userId"),
  );
  check(
    "missing target safe bounce",
    redirect.includes("NOTIFICATION_MISSING_TARGET_HREF"),
  );
  /**
   * DRIFT ONARIMI (Wave I, 2026-08-31). Eski beklenti okundu-yazımını
   * RENDER içinde arıyordu; ürün kararı KB-22 Dilim 1 (2026-08-28) bunu
   * bilinçli değiştirdi: "okundu" bir KULLANICI EYLEMİDİR — sayfa salt
   * okunur, yazım ekran açıldıktan sonra istemcinin çağırdığı yetkili
   * POST'ta yürür ve yönlendirme ancak BAŞARIDAN SONRA yapılır. Ölçülen
   * güncel sözleşme üç bacaklıdır ve GEVŞEK değildir:
   * sayfa yazmaz + istemci başarı koşullu yönlendirir + POST tek yetkiliyle
   * sahiplik altında işaretler.
   */
  const readRedirectClient = read(
    "src/components/panel/NotificationReadRedirect.tsx",
  );
  const readApi = read("src/app/api/notifications/[id]/read/route.ts");
  check(
    "single mark read via authorized POST after screen open",
    !redirect.includes("markNotificationAsRead(") &&
      redirect.includes("NotificationReadRedirect") &&
      readRedirectClient.includes("/read") &&
      readRedirectClient.includes("if (!response.ok)") &&
      readRedirectClient.includes("router.replace") &&
      readApi.includes("markNotificationAsRead(user.id, id"),
  );
  check(
    "published producer uses taleplerim + request.id",
    createReq.includes("actionUrl: `/panel/taleplerim/${request.id}`") &&
      createReq.includes('type: "REQUEST_PUBLISHED"'),
  );
  check(
    "match producer uses talepler",
    distribute.includes("actionUrl: `/panel/talepler/${request.id}`"),
  );
  check(
    "offer producer uses gelen-teklifler",
    offer.includes("actionUrl: `/panel/gelen-teklifler`"),
  );
  check(
    "alert producer uses talepler",
    alerts.includes("/panel/talepler/${requestId}"),
  );
  check("list uses unread helper", list.includes("notificationIsUnread"));
  check("mark all button on list", list.includes("MarkAllNotificationsReadButton"));
  check("empty state has no mark-all", list.includes("Henüz bildirim yok"));
  check("mark all API uses session user", api.includes("requireUser") && api.includes("markAllNotificationsAsRead(user.id)"));
  check("mark all no client userId", !api.includes("body.userId"));
  check("button posts read-all", button.includes("/api/notifications/read-all"));
  check("disabled when unread 0", button.includes("unreadCount <= 0"));
  check("mark all updateMany unread where", mark.includes("unreadNotificationWhere"));
  check("bell count same unread where", panelData.includes("unreadNotificationWhere"));
  check(
    "home click uses notification id route",
    home.includes("`/panel/bildirimler/r/${notification.id}`") ||
      sayfamData.includes("`/panel/bildirimler/r/${notification.id}`"),
  );
  check(
    "request detail still includes offer media",
    requestDetail.includes("media:") && requestDetail.includes("prisma.request.findFirst"),
  );
  check(
    "PanelShell bell uses unreadNotifications",
    panelShell.includes("unreadNotifications") && panelShell.includes("Bell"),
  );
  check(
    "read route revalidates panel surfaces",
    mark.includes("revalidatePath(\"/panel\", \"layout\")") &&
      mark.includes("revalidatePath(\"/panel\")") &&
      mark.includes("revalidatePath(\"/panel/bildirimler\")"),
  );
  check(
    "read route is dynamic",
    redirect.includes("export const dynamic = \"force-dynamic\"") &&
      redirect.includes("await connection()"),
  );
  check(
    "owned lookup is user-scoped",
    redirect.includes("where: { id, userId: user.id }") &&
      mark.includes("id: notificationId") &&
      mark.includes("userId"),
  );
  check(
    "single-row mark is unread-gated and idempotent",
    mark.includes("unreadNotificationWhere") &&
      mark.includes("status: \"READ\"") &&
      mark.includes("readAt: now"),
  );
  check(
    "list and sayfam skip prefetch of read route",
    list.includes("prefetch={false}") &&
      read("src/components/panel/sayfam/PanelSayfamActivityFeed.tsx").includes(
        "prefetch={false}",
      ),
  );
  check(
    "back navigation refreshes stale layout",
    panelShell.includes("pageshow") && panelShell.includes("event.persisted"),
  );
}

console.log("\n=== REGRESSION TOUCH GUARD ===\n");
{
  const radar = read("src/lib/monetization/talepo-radar.ts");
  const analiz = read("src/server/monetization/professional-analytics.ts");
  const media = read("src/server/offer/offer-media-service.ts");
  check("radar unchanged by notification dest", !radar.includes("bildirimler/r"));
  check("analiz unchanged", !analiz.includes("bildirimler/r"));
  check("offer media authority intact", media.includes("validateImageBuffer"));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}
