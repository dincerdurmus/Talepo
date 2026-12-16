import { QuietHint } from "@/components/panel/QuietHint";
import { redirect } from "next/navigation";
import { CompanyProfilePanel, CompanyActions } from "@/components/panel/CompanyProfilePanel";

import { CompanyMatchingPreferences } from "@/components/panel/CompanyMatchingPreferences";
import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { preferenceKey, readCompanyPreferences } from "@/server/company/matching-preferences";
import { CompanyCategoriesForm } from "@/components/panel/CompanyCategoriesForm";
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

  const categories = editableCategories.map(({ id, name, slug }) => ({
    id, name, slug, preference: preferences?.get(preferenceKey(workspace.companyId, id)) ?? null,
  }));
  const categoryNames = categories.map((entry) => entry.name).join(", ");
  const preference = categories.length === 1 ? categories[0].preference : null;
  const matchingSummary = preference?.paused ? "Eşleşmeler duraklatıldı" : [
    preference?.cities.join(", "),
    preference?.minUnits && `En az ${preference.minUnits.toLocaleString("tr-TR")} adet`,
  ].filter(Boolean).join(" · ");

  return (
    <section className="tp-company-page">
      <header className="tp-company-head">
        <h1>Firma profili</h1>
        <CompanyActions inventory={!!workspace.features.hidden_inventory} />
      </header>

      {personalMismatch && mismatchDetail && (
        <div className="mb-5">
          <PersonalPlanMismatchBanner detail={mismatchDetail} />
        </div>
      )}

      {canEdit ? (
        <CompanyProfilePanel
          key={workspace.companyId}
          companyId={workspace.companyId}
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
          categoryNames={categoryNames}
          matchingSummary={matchingSummary}
          categories={
            <CompanyCategoriesForm
              companyId={workspace.companyId}
              initialSlugs={activeCategorySlugs}
              aiEnabled={entitlements.features.ai_offer_assistant === true}
            />
          }
          matching={categories.length ? (
            <CompanyMatchingPreferences
              companyId={workspace.companyId}
              categories={categories}
              provinces={TURKEY_IL_NAMES}
            />
          ) : null}
        />
      ) : (
        <div className="tp-company-readonly" aria-label="Firma profilini görüntüle" role="region">
          <h2>{company.name}</h2>
          <p>{[company.district, company.city].filter(Boolean).join(", ")}</p>
          <p className="whitespace-pre-wrap">{company.description || "Firma tanıtımı henüz eklenmedi."}</p>
          <h3>Hizmet kategorileri</h3>
          <p>{categoryNames || "Henüz kategori seçilmedi."}</p>
          <p>Firma ayarlarını değiştirmek için firma sahibine başvurun.</p>
        </div>
      )}

      <footer className="tp-company-foot">
        {canEdit && !workspace.features.hidden_inventory && activeCategorySlugs.length >= 3 && <QuietHint kind="inventory"/>}
        <details>
          <summary>Firma üyeliği ve ekip hakları</summary>
          <p>{TEAM_PLAN_SCOPE_NOTE}</p>
        </details>
      </footer>
    </section>
  );
}
