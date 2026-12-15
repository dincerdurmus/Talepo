import { QuietHint } from "@/components/panel/QuietHint";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, Boxes, Users } from "lucide-react";

import { CompanyMatchingPreferences } from "@/components/panel/CompanyMatchingPreferences";
import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { preferenceKey, readCompanyPreferences } from "@/server/company/matching-preferences";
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

  const canEdit = canManageCompany(workspace.role);
  const company = await prisma.company.findFirst({
    where: { id: workspace.companyId, deletedAt: null },
    select: {
      name: true,
      legalName: canEdit,
      description: true,
      phone: canEdit,
      email: canEdit,
      websiteUrl: canEdit,
      city: true,
      district: true,
      address: canEdit,
      taxNumber: canEdit,
      taxOffice: canEdit,
      logoUrl: canEdit,
      coverUrl: canEdit,
    },
  });

  if (!company) {
    redirect("/panel/firma/yeni");
  }

  const categoryRows = await prisma.companyCategory.findMany({
    where: { companyId: workspace.companyId },
    select: { category: { select: { id: true, slug: true, name: true, isActive: true } } },
  });
  const editableCategories = categoryRows.map((row) => row.category).filter((category) => category.isActive);
  const preferences = canEdit
    ? await readCompanyPreferences(prisma, [workspace.companyId], editableCategories.map((category) => category.id))
    : null;
  const activeCategorySlugs = categoryRows.map((row) => row.category.slug);

  return (
    <>
      <section className="px-1 pb-5 pt-1">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="talepo-page-title text-3xl">Firma profili</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#4b635f]">
              Müşteriler tekliflerinde ve mesajlarda bu profili görür. {workspace.companyName} profilini
              ve hizmet kategorilerini yalnız firma sahibi düzenler.
            </p>
          </div>
          <nav aria-label="Firma işlemleri" className="flex flex-wrap gap-2">
            <Link href="/panel/ekip" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-teal-950/15 bg-white px-4 text-sm font-semibold text-teal-900 hover:border-teal-800/45">
              <Users className="h-4 w-4" />
              Ekip
            </Link>
            <Link href="/panel/envanter" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-teal-950/15 bg-white px-4 text-sm font-semibold text-teal-900 hover:border-teal-800/45">
              <Boxes className="h-4 w-4" />
              {workspace.features.hidden_inventory ? "Gizli Envanter" : "Gizli Envanter eklentisi"}
            </Link>
            <Link href="/panel/firma/yeni" className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-[#4b635f] hover:underline">
              <Building2 className="h-4 w-4" />
              Yeni firma oluştur
            </Link>
          </nav>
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

      {canEdit ? <div className="space-y-5">
        {!workspace.features.hidden_inventory && activeCategorySlugs.length >= 3 && <QuietHint kind="inventory"/>}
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
        <CompanyMatchingPreferences
          companyId={workspace.companyId}
          categories={editableCategories.map(({ id, name, slug }) => ({
            id, name, slug, preference: preferences?.get(preferenceKey(workspace.companyId, id)) ?? null,
          }))}
          provinces={TURKEY_IL_NAMES}
        />
      </div> : (
        <div className="rounded-[24px] border border-black/[0.06] bg-white p-6">
          <p className="text-sm text-black/60">Firma ayarlarını değiştirmek için firma sahibine başvurun.</p>
          <details className="mt-3">
            <summary className="cursor-pointer py-2 text-sm font-semibold text-teal-800">Firma profilini görüntüle</summary>
            <div className="mt-2 space-y-2 border-t border-teal-900/10 pt-4 [overflow-wrap:anywhere]">
              <h2 className="text-xl font-semibold">{company.name}</h2>
              <p className="text-sm text-[#4b635f]">{[company.district, company.city].filter(Boolean).join(", ")}</p>
              <p className="whitespace-pre-wrap text-sm leading-6">{company.description || "Firma tanıtımı henüz eklenmedi."}</p>
              <h3 className="pt-2 text-sm font-semibold">Hizmet kategorileri</h3>
              <p className="text-sm text-[#4b635f]">{categoryRows.filter(row => row.category.isActive).map(row => row.category.name).join(", ") || "Henüz kategori seçilmedi."}</p>
            </div>
          </details>
        </div>
      )}
    </>
  );
}
