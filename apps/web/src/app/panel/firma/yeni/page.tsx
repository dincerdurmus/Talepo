import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { CompanyCreateForm } from "@/components/panel/CompanyCreateForm";
import { CompanyWorkspaceOptions } from "@/components/panel/CompanyWorkspaceOptions";
import { FeatureUpgradeGate } from "@/components/panel/FeatureUpgradeGate";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { canCreateCompanyWorkspace } from "@/lib/membership/workspace-effective-plan";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { requireUser } from "@/server/auth/require-user";

export default async function YeniFirmaPage() {
  const user = await requireUser();
  const [workspace, personal] = await Promise.all([
    getCompanyWorkspace(user.id),
    resolveEntitlements(user.id, { preferUserSubject: true }),
  ]);

  return (
    <>
      <section className="py-4 sm:py-6">
        <Link
          href={workspace ? "/panel/firma" : "/panel"}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-teal-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {workspace ? "Firma profiline dön" : "Panele dön"}
        </Link>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.05em] sm:text-5xl">
          {workspace ? "Yeni firma oluştur" : "Firma çalışma alanı"}
        </h1>
      </section>

      {workspace ? (
        <p className="mb-5 rounded-2xl border border-teal-800/15 bg-white p-4 text-sm leading-6 text-[#4b635f] [overflow-wrap:anywhere]">
          Şu anda <strong>{workspace.companyName}</strong> hesabındasınız.
          Başka bir firmanız varsa hesap menüsünden geçiş yapabilirsiniz.
        </p>
      ) : (
        <CompanyWorkspaceOptions userId={user.id} destination="/panel/firma" />
      )}

      {canCreateCompanyWorkspace(personal.effectivePlanTier) ? (
        <CompanyCreateForm />
      ) : (
        <FeatureUpgradeGate
          feature="unlimited_offers"
          title="Yeni firma oluştur"
          description="Yeni bir firma oluşturmak için kişisel hesabınızda Profesyonel üyelik gerekir. Mevcut bir firmaya davetle katılabilirsiniz. Gizli Envanter ayrı ücretli bir eklentidir."
          ctaLabel="Profesyoneli incele"
        />
      )}
    </>
  );
}
