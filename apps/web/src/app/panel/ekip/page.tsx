import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";

import { CompanyWorkspaceOptions } from "@/components/panel/CompanyWorkspaceOptions";
import { TeamManager } from "@/components/panel/TeamManager";
import { getCompanySeatUsage } from "@/server/company/assert-company-seat";
import { canManageCompany, canViewTeamOffers, normalizeCompanyRole } from "@/lib/membership/company-permissions";
import { WorkspaceHeading, toolAction, toolCard, toolColumns, toolGlyph, toolSecondary, toolText, toolTitle } from "@/components/panel/WorkspaceTools";
import {
  assertCompanyMembership,
  getCompanyWorkspace,
} from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";

export default async function TeamPage() {
  const user = await requireUser();
  const workspace = await getCompanyWorkspace(user.id);

  if (!workspace) {
    const pendingInvite = await prisma.companyMember.findFirst({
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
        company: { select: { name: true } },
      },
    });

    return (
      <>
        <PageHeader />
        <div className={toolColumns}>
          <CompanyWorkspaceOptions userId={user.id} destination="/panel/ekip" />
          <section className={toolCard}>
            <span className={toolGlyph}><Users size={22} aria-hidden /></span>
            <h2 className={`mt-4 ${toolTitle}`}>Ekibinizi oluşturun</h2>
            <p className={`mt-2 max-w-xl ${toolText}`}>
              Ekip için bir firma hesabı gerekir. Davet aldıysanız bildirimlerden kabul edebilirsiniz.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              {pendingInvite && (
                <Link href="/panel/bildirimler" className={toolAction}>
                  Daveti gör ({pendingInvite.company.name})
                </Link>
              )}
              <Link href="/panel/firma/yeni" className={pendingInvite ? toolSecondary : toolAction}>
                Firma oluştur <ArrowRight size={17} aria-hidden />
              </Link>
            </div>
          </section>
        </div>
      </>
    );
  }

  // PLAN entitlement: team_management (legacy CORPORATE_KEYS; not a purchasable Corporate SKU).
  if (!workspace.features.team_management) {
    return (
      <>
        <PageHeader companyName={workspace.companyName} />
        <div className={toolCard}>
          <span className={toolGlyph}><Users size={22} aria-hidden /></span>
          <h2 className={`mt-4 ${toolTitle}`}>
            Ekip yönetimi Profesyonel çalışma alanında
          </h2>
          <p className={`mt-2 max-w-xl ${toolText}`}>
            {canManageCompany(workspace.role)
              ? "Ekibinize üye davet etmek için firma çalışma alanınızda Profesyonel üyelik gerekir."
              : "Ekip davetlerini açmak için firma sahibinin Profesyonel üyeliği etkinleştirmesi gerekir."}
          </p>
          <Link
            href="/panel/plan"
            className={`mt-5 ${toolAction}`}
          >
            Planı incele
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </>
    );
  }

  const membership = await assertCompanyMembership(user.id, workspace.companyId);
  const canInvite =
    !!membership && canManageCompany(membership.role);
  const canRemove = !!membership && canManageCompany(membership.role);
  const canViewOffers =
    !!membership && canViewTeamOffers(membership.role);

  const members = await prisma.companyMember.findMany({
    where: {
      companyId: workspace.companyId,
      status: { in: ["ACTIVE", "INVITED"] },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    include: {
      user: {
        select: { id: true, name: true, email: true, image: true },
      },
    },
  });

  const offersByUserId: Record<
    string,
    Array<{
      id: string;
      title: string | null;
      amount: string;
      currency: string;
      status: string;
      submittedAt: Date | null;
      request: { id: string; title: string; city: string | null };
    }>
  > = {};

  if (canViewOffers && members.length > 0) {
    const offers = await prisma.offer.findMany({
      where: {
        companyId: workspace.companyId,
        status: { not: "DRAFT" },
        submittedById: { in: members.map((m) => m.userId) },
      },
      orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: {
        id: true,
        title: true,
        amount: true,
        currency: true,
        status: true,
        submittedAt: true,
        submittedById: true,
        request: {
          select: { id: true, title: true, city: true },
        },
      },
    });

    for (const offer of offers) {
      const list = offersByUserId[offer.submittedById] ?? [];
      list.push({
        id: offer.id,
        title: offer.title,
        amount: offer.amount.toString(),
        currency: offer.currency,
        status: offer.status,
        submittedAt: offer.submittedAt,
        request: offer.request,
      });
      offersByUserId[offer.submittedById] = list;
    }
  }

  const seatUsage = await getCompanySeatUsage({
    companyId: workspace.companyId,
  });

  return (
    <>
      <PageHeader companyName={workspace.companyName} />
      <TeamManager
        companyName={workspace.companyName}
        canInvite={canInvite}
        canRemove={canRemove}
        canViewOffers={canViewOffers}
        currentUserId={user.id}
        currentUserRole={membership?.role ?? null}
        initialOffersByUserId={offersByUserId}
        seatUsage={
          seatUsage.includedSeats != null
            ? {
                activeSeats: seatUsage.activeSeats,
                includedSeats: seatUsage.includedSeats,
                memberLimit: seatUsage.memberSeats.limit!,
                analysisLimit: seatUsage.analysisSeats.limit!,
                extraSeatPurchaseReady: false,
              }
            : null
        }
        initialMembers={members.map((member) => ({
          id: member.id,
          role: normalizeCompanyRole(member.role) ?? member.role,
          status: member.status,
          invitedAt: member.invitedAt,
          joinedAt: member.joinedAt,
          user: member.user,
        }))}
      />
    </>
  );
}

function PageHeader({ companyName }: { companyName?: string }) {
  return (
    <WorkspaceHeading
      title="Ekip"
      link={companyName ? { href: "/panel/firma", label: "Firma profili" } : undefined}
    >
      {companyName && <>{companyName} · Ekip üyeleri, davetler ve yetkiler</>}
    </WorkspaceHeading>
  );
}
