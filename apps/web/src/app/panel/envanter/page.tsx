import Link from "next/link";
import { ArrowRight, Boxes } from "lucide-react";

import { HiddenInventoryOfferCard } from "@/components/panel/CompanyAddonOfferCard";
import { CompanyWorkspaceOptions } from "@/components/panel/CompanyWorkspaceOptions";
import { WorkspaceHeading, toolAction, toolCard, toolColumns, toolGlyph, toolText, toolTitle } from "@/components/panel/WorkspaceTools";
import { InventoryManager } from "@/components/panel/InventoryManager";
import { hasHiddenInventoryAccess } from "@/lib/membership/hidden-inventory-access";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/server/auth/require-user";

export default async function InventoryPage() {
  const user = await requireUser();
  const workspace = await getCompanyWorkspace(user.id);

  if (!workspace) {
    return (
      <>
        <PageHeader />
        <div className={toolColumns}>
          <CompanyWorkspaceOptions userId={user.id} destination="/panel/envanter" />
          <section className={toolCard}>
            <span className={toolGlyph}><Boxes size={22} aria-hidden /></span>
            <h2 className={`mt-4 ${toolTitle}`}>Firma hesabı gerekli</h2>
            <p className={`mt-2 max-w-xl ${toolText}`}>
              Gizli Envanter, firma hesabınıza ekleyebileceğiniz ücretli bir özelliktir.
              Bireysel Professional hesapta açılmaz.
            </p>
            <Link href="/panel/firma/yeni" className={`mt-5 ${toolAction}`}>
              Firma oluştur <ArrowRight size={17} aria-hidden />
            </Link>
          </section>
        </div>
      </>
    );
  }

  if (
    !hasHiddenInventoryAccess({
      effectivePlanTier: workspace.planTier,
      subjectType: "company",
      features: workspace.features,
    })
  ) {
    return (
      <>
        <PageHeader companyName={workspace.companyName} />
        <HiddenInventoryOfferCard />
      </>
    );
  }

  const items = await prisma.companyInventoryItem.findMany({
    where: { companyId: workspace.companyId, isActive: true },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <>
      <PageHeader companyName={workspace.companyName} />
      <InventoryManager
        companyName={workspace.companyName}
        canImport={Boolean(workspace.features.inventory_import)}
        initialItems={items.map((item) => ({
          id: item.id,
          updatedAt:item.updatedAt.toISOString(), attributes:item.attributes as import("@/components/panel/InventoryManager").InventoryItemDTO["attributes"],
          title: item.name || item.title || "",
          categoryLabel: item.categoryLabel,
          quantity: item.quantity,
          unit: item.unit,
          sku: item.sku,
          city: item.city,
          notes: item.notes,
        }))}
      />
    </>
  );
}

function PageHeader({ companyName }: { companyName?: string }) {
  return (
    <WorkspaceHeading
      title="Gizli envanter"
      link={companyName ? { href: "/panel/firma", label: "Firma profili" } : undefined}
    >
      {companyName && <>{companyName} · </>}Stoklarınızı yalnızca firmanız görür.
      Talepo, ürünlerinizi uygun taleplerle eşleştirir.
    </WorkspaceHeading>
  );
}
