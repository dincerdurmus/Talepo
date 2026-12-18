import { WorkspaceHeading, toolColumns, toolText } from "@/components/panel/WorkspaceTools";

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
      <WorkspaceHeading
        title={workspace ? "Yeni firma" : "Firma hesabı"}
        link={workspace
          ? { href: "/panel/firma", label: "Firma profili" }
          : { href: "/panel", label: "Panele dön" }}
      />
      <div className={toolColumns}>
        {workspace ? (
          <p className={`rounded-[20px] bg-[#e2f4ee] p-5 [overflow-wrap:anywhere] ${toolText}`}>
            Şu anda <strong className="font-medium text-[#0b433b]">{workspace.companyName}</strong> hesabındasınız.
            Diğer firmalarınıza hesap menüsünden geçebilirsiniz.
          </p>
        ) : (
          <CompanyWorkspaceOptions userId={user.id} destination="/panel/firma" />
        )}

        {canCreateCompanyWorkspace(personal.effectivePlanTier) ? (
          <CompanyCreateForm />
        ) : (
          <FeatureUpgradeGate
            presentation="signal"
            feature="unlimited_offers"
            title="Yeni firma oluştur"
            description="Yeni bir firma oluşturmak için kişisel hesabınızda Profesyonel üyelik gerekir. Mevcut bir firmaya davetle katılabilirsiniz. Gizli Envanter ayrı ücretli bir eklentidir."
            ctaLabel="Profesyoneli incele"
          />
        )}
      </div>
    </>
  );
}
