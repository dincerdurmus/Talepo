import { headers } from "next/headers";
import { redirect } from "next/navigation";
import "./panel-shell.css";
import "./pro-tools.css";
import "./trade.css";

import {
  PanelShell,
  type PanelWorkspace,
} from "@/components/panel/PanelShell";
import { authPageHref, PANEL_PATH_HEADER, panelReturnPath } from "@/lib/auth/return-path";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { getPlanDefinition } from "@/lib/membership/plans";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import {
  countUnreadOutgoingOfferEvents,
  getPanelSummary,
  getUnreadMessageCount,
} from "@/lib/panel/get-panel-data";
import { prisma } from "@/lib/prisma";
import { VerifyEmailButton } from "@/components/panel/profile/VerifyEmailButton";
import { isVerifiedEmailRequired } from "@/server/auth/email-verification";
import {
  AuthenticationError,
  requireUser,
} from "@/server/auth/require-user";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let user;

  try {
    user = await requireUser({ allowDbUnavailable: true });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      const path = panelReturnPath((await headers()).get(PANEL_PATH_HEADER));
      redirect(authPageHref("/giris", path));
    }
    throw error;
  }

  const dbUnavailable = user.dbUnavailable;

  let unreadNotifications = 0;
  let unreadMessages = 0;
  let unreadIncomingOfferEvents = 0;
  let unreadOutgoingOfferEvents = 0;
  let features: Record<string, boolean> | undefined;
  let companies: { id: string; name: string }[] = [];
  let workspace: PanelWorkspace = {
    mode: "personal",
    planTier: "STANDARD",
    planLabel: getPlanDefinition("STANDARD").label,
    quotaUnlimited: false,
    quotaRemaining: 5,
  };

  /*
   * E-posta doğrulaması zorunluyken (REQUIRE_VERIFIED_EMAIL) doğrulanmamış
   * hesap panelin üstünde bir kez uyarı görür (2026-12-06). Anahtar kapalıyken
   * hiçbir şey değişmez; Google gibi dış girişle gelen hesap doğrulanmış sayılır.
   */
  let needsEmailVerification = false;
  if (!dbUnavailable && isVerifiedEmailRequired()) {
    const row = await prisma.user
      .findUnique({
        where: { id: user.id },
        select: { emailVerified: true, _count: { select: { accounts: true } } },
      })
      .catch(() => null);
    needsEmailVerification = Boolean(row && !row.emailVerified && row._count.accounts === 0);
  }

  if (!dbUnavailable) {
    const contextOptions = await getCompanyContextOptions();

    // Memberships drive the account switcher — load independently so a
    // summary/entitlement glitch cannot wipe the company list.
    try {
      const memberships = await prisma.companyMember.findMany({
        where: {
          userId: user.id,
          status: "ACTIVE",
          company: {
            deletedAt: null,
            status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
          },
        },
        orderBy: { joinedAt: "desc" },
        select: {
          company: { select: { id: true, name: true } },
        },
      });
      companies = memberships.map((item) => ({
        id: item.company.id,
        name: item.company.name,
      }));
    } catch (error) {
      console.error("[panel] Firma listesi alınamadı:", error);
    }

    try {
      /**
       * RENDER SALT-OKUNURDUR (KB-22, 2026-08-28).
       *
       * Burada eskiden `processUrgentNoOfferNudges` çağrılıyordu: rozet
       * sayımlarından önce vadesi gelen "teklif gelmedi" nudge'ları
       * ÜRETİLİYORDU. Bu layout `force-dynamic` + `revalidate = 0` olduğu
       * için iş her RSC isteğinde koşuyordu — navigasyon, `router.refresh()`
       * ve `<Link>` prefetch'i dâhil. Sayfayı görüntülemek (hatta bir bağlantı
       * üstüne gelmek) kalıcı ve geri alınamaz bir ürün davranışını
       * tüketiyordu.
       *
       * İş artık iki AÇIK sınırda yürür: `POST /api/notifications/urgent-nudge`
       * (poller, `requireUser`) ve `GET /api/cron/urgent-nudge` (zamanlanmış,
       * `CRON_SECRET`). Aşağıdaki sayımlar salt-okunurdur ve rozet davranışı
       * değişmez.
       */
      const [summary, messageCount, entitlements] = await Promise.all([
        getPanelSummary(user.id),
        getUnreadMessageCount(user.id),
        resolveEntitlements(user.id, contextOptions),
      ]);

      unreadNotifications = summary.unreadNotifications;
      unreadMessages = messageCount;
      unreadIncomingOfferEvents = summary.unreadIncomingOfferEvents;
      features = entitlements.features;

      // Any active company subject is a company workspace. Plan tier only
      // gates features (envanter etc.), not whether the firm appears in UI.
      const inCompanyWorkspace = entitlements.subject.type === "company";
      const companyId = inCompanyWorkspace ? entitlements.subject.id : null;

      const [companyMedia, outgoingUnread] = await Promise.all([
        companyId
          ? prisma.company.findUnique({
              where: { id: companyId },
              select: { logoUrl: true },
            })
          : Promise.resolve(null),
        countUnreadOutgoingOfferEvents(user.id, companyId),
      ]);

      unreadOutgoingOfferEvents = outgoingUnread;
      const companyLogoUrl = companyMedia?.logoUrl ?? null;

      workspace = {
        mode: inCompanyWorkspace ? "corporate" : "personal",
        companyId,
        companyName: inCompanyWorkspace
          ? entitlements.subject.name
          : null,
        companyLogoUrl,
        companyRole: entitlements.companyRole,
        planTier: entitlements.effectivePlanTier,
        planLabel: entitlements.planLabel,
        quotaUnlimited: entitlements.quota.isUnlimited,
        quotaRemaining: entitlements.quota.remaining,
      };
    } catch (error) {
      console.error("[panel] Özet verileri alınamadı:", error);
    }
  }

  return (
    <PanelShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
        membershipNumber: user.membershipNumber,
        platformRole: user.platformRole,
      }}
      unreadNotifications={unreadNotifications}
      unreadMessages={unreadMessages}
      unreadIncomingOfferEvents={unreadIncomingOfferEvents}
      unreadOutgoingOfferEvents={unreadOutgoingOfferEvents}
      dbUnavailable={dbUnavailable}
      features={features}
      workspace={workspace}
      companies={companies}
    >
      {needsEmailVerification ? (
        <section className="mb-4 rounded-[20px] border border-amber-200 bg-amber-50 px-5 py-4" data-testid="panel-email-verify">
          <p className="text-sm font-semibold text-amber-950">E-posta adresini doğrula</p>
          <p className="mt-1 text-sm leading-6 text-amber-950/75">
            Talep yayınlamak ve teklif vermek için e-posta adresini doğrulaman gerekiyor. Gelen
            kutunu kontrol et ya da yeni bağlantı iste.
          </p>
          <VerifyEmailButton />
        </section>
      ) : null}
      {children}
    </PanelShell>
  );
}
