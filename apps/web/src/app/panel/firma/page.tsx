import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";

import { CompanyCategoriesForm } from "@/components/panel/CompanyCategoriesForm";
import { CompanySettingsForm } from "@/components/panel/CompanySettingsForm";
import { PersonalPlanMismatchBanner } from "@/components/panel/PersonalPlanMismatchBanner";
import { canManageCompany } from "@/lib/membership/company-permissions";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import {
  formatPersonalPlanMismatchDetail,
  hasPersonalPlanMismatch,
  TEAM_PLAN_SCOPE_NOTE,
} from "@/lib/membership/membership-rules";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";

export default async function FirmaAyarlariPage() {
  const user = await requireUser();
  const workspace = await getCompanyWorkspace(user.id);
  const entitlements = await resolveEntitlements(
    user.id,
    await getCompanyContextOptions(),
  );
  const personalMismatch = hasPersonalPlanMismatch(entitlements);
  const mismatchDetail = personalMismatch
    ? formatPersonalPlanMismatchDetail(entitlements)
    : null;

  if (!workspace) {
    redirect("/panel/firma/yeni");
  }

  const company = await prisma.company.findFirst({
    where: { id: workspace.companyId, deletedAt: null },
    select: {
      name: true,
      legalName: true,
      description: true,
      phone: true,
      email: true,
      websiteUrl: true,
      city: true,
      district: true,
      address: true,
      taxNumber: true,
      taxOffice: true,
      logoUrl: true,
      coverUrl: true,
    },
  });

  if (!company) {
    redirect("/panel/firma/yeni");
  }

  const activeCategorySlugs = (
    await prisma.companyCategory.findMany({
      where: { companyId: workspace.companyId },
      select: { category: { select: { slug: true } } },
    })
  ).map((row) => row.category.slug);

  return (
    <>
      <section className="py-4 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-semibold tracking-[-0.05em] sm:text-5xl">
              Firma ayarları
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-black/45">
              {workspace.companyName} profilini ve hizmet kategorilerini yalnızca firma sahibi düzenleyebilir.
            </p>
          </div>
          <Link
            href="/panel/firma/yeni"
            className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2.5 text-sm font-semibold text-black/70 transition hover:border-black/25 hover:text-black"
          >
            <Building2 className="h-4 w-4" />
            Yeni firma oluştur
          </Link>
        </div>
      </section>

      {personalMismatch && mismatchDetail && (
        <section className="mb-5">
          <PersonalPlanMismatchBanner detail={mismatchDetail} />
        </section>
      )}

      <p className="mb-5 rounded-[18px] border border-teal-900/10 bg-[#f0fdfa] px-4 py-3 text-sm leading-6 text-teal-900/70">
        {TEAM_PLAN_SCOPE_NOTE}
      </p>

      {canManageCompany(workspace.role) ? <div className="space-y-5">
        <CompanySettingsForm
          initial={{
            name: company.name,
            legalName: company.legalName ?? "",
            description: company.description ?? "",
            phone: company.phone ?? "",
            email: company.email ?? "",
            websiteUrl: company.websiteUrl ?? "",
            city: company.city ?? "",
            district: company.district ?? "",
            address: company.address ?? "",
            taxNumber: company.taxNumber ?? "",
            taxOffice: company.taxOffice ?? "",
            logoUrl: company.logoUrl,
            coverUrl: company.coverUrl,
          }}
        />
        <CompanyCategoriesForm
          initialSlugs={activeCategorySlugs}
          aiEnabled={entitlements.features.ai_offer_assistant === true}
        />
      </div> : (
        <div className="rounded-[24px] border border-black/[0.06] bg-white p-6">
          <p className="text-sm text-black/60">Firma ayarlarını değiştirmek için firma sahibine başvurun.</p>
          <Link href={`/panel/firma-profil/${workspace.companyId}`} className="mt-3 inline-block text-sm font-semibold text-teal-800">
            Firma profilini görüntüle
          </Link>
        </div>
      )}
    </>
  );
}
