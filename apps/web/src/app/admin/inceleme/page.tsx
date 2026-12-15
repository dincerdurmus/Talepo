import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { AdminReviewCenter } from "@/components/admin/AdminReviewCenter";
import { AdminShell } from "@/components/admin/AdminShell";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import {
  PlatformAuthorizationError,
  requirePlatformAdmin,
} from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

export const dynamic = "force-dynamic";

/**
 * İNCELEMEDEKİ TALEPLER (kurucu, 2026-12-02). Kapı diğer admin sayfalarıyla
 * aynı kalıptır: yetki + MFA, yoksa sayfa yokmuş gibi davranır. Karar yetkisi
 * uçta ayrıca denetlenir; buradaki bayrak yalnız düğmeleri gösterir.
 */
export default async function AdminReviewPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  let admin;
  try {
    admin = await requirePlatformAdmin("moderation.view");
  } catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (
      error instanceof AuthenticationError ||
      error instanceof PlatformAuthorizationError
    ) {
      notFound();
    }
    throw error;
  }
  if (
    !verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)
  ) {
    notFound();
  }

  const { request } = await searchParams;
  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="İncelemedeki talepler">
      <h1 className="sr-only">İncelemedeki talepler</h1>
      <AdminReviewCenter canManage={hasAdminPermission(admin.platformRole, "moderation.manage")} requestId={request} />
    </AdminShell>
  );
}
