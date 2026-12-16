import "./composer.css";
import { PurchaseMemoryProvider } from "@/components/panel/my-requests/BuyerReorder";
import Link from "next/link";
import type { ReactNode } from "react";
import { CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { canMutateCompanyWorkspace } from "@/lib/membership/company-permissions";
import { isLocalRequestPreview } from "@/server/request/local-preview";

/** Explain the role before a company analyst spends time composing a request. */
export default async function RequestCreationLayout({ children }: { children: ReactNode }) {
  if (isLocalRequestPreview()) return <><aside role="status" className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm text-amber-950">Yerel taslak denemesi · İlan yayımlanmaz · Kategori listesi yerel önizlemedir</aside>{children}</>;
  const { assertCompanyMembership } = await import("@/lib/panel/company-workspace");
  const { AuthenticationError, requireUser } = await import("@/server/auth/require-user");
  const options = await getCompanyContextOptions();
  const companyId = options.preferUserSubject ? null : options.companyId ?? null;
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (error instanceof AuthenticationError || !companyId) return children;
    throw error;
  }
  const membership = companyId ? await assertCompanyMembership(user.id, companyId) : null;
  if (membership && !canMutateCompanyWorkspace(membership.role)) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-16">
        <CompanyReadOnlyNotice />
        <Link href="/panel/analiz" className="mt-5 inline-block font-semibold text-teal-800">
          Firma analizlerine dön
        </Link>
      </main>
    );
  }
  const { loadSavedPurchases } = await import("@/server/request/reorder");
  const purchases = await loadSavedPurchases({ userId: user.id, companyId }).catch(() => []);
  const memories = purchases.filter((row) => row.saved && row.fields.length > 0);
  if (!memories.length) return children;
  return <PurchaseMemoryProvider purchases={memories}>{children}</PurchaseMemoryProvider>;
}
