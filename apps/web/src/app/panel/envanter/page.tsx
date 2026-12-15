import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { HiddenInventoryOfferCard } from "@/components/panel/CompanyAddonOfferCard";
import { CompanyWorkspaceOptions } from "@/components/panel/CompanyWorkspaceOptions";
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
        <CompanyWorkspaceOptions userId={user.id} destination="/panel/envanter" />
        <Locked
          title="Firma çalışma alanı gerekli"
          body="Gizli Envanter yalnız firma çalışma alanında, ücretli eklenti olarak kullanılır. Bireysel Professional hesapta açılmaz."
          href="/panel/firma/yeni"
          cta="Firma oluştur"
        />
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
    <section className="px-1 pb-5 pt-1">
      <h1 className="talepo-page-title text-3xl">Gizli envanter</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#4b635f]">
        {companyName ? `${companyName} stokları. ` : ""}Uygun talep gelince eşleşme
        için kullanılır. Rakipler stok listeni görmez.
      </p>
      {companyName && (
        <Link href="/panel/firma" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal-800 hover:underline">
          Firma profiline dön <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </section>
  );
}

function Locked({
  title,
  body,
  href,
  cta = "Plana git",
}: {
  title: string;
  body: string;
  href: string;
  cta?: string;
}) {
  return (
    <div className="rounded-[28px] border border-teal-800/15 bg-[#e7f7f2] p-8">
      <h2 className="text-2xl font-semibold text-teal-950">{title}</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-teal-950/70">{body}</p>
      <Link
        href={href}
        className="mt-6 inline-flex items-center gap-2 rounded-full bg-teal-800 px-5 py-3 text-sm font-semibold text-white"
      >
        {cta}
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
