import { cookies } from "next/headers";
import { notFound } from "next/navigation";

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
export default async function AdminReviewPage() {
  let admin;
  try {
    admin = await requirePlatformAdmin("moderation.view", { skipMfa: true });
  } catch (error) {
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

  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="İncelemedeki talepler">
      <AdminReviewCenter canManage={hasAdminPermission(admin.platformRole, "moderation.manage")} />
    </AdminShell>
  );
}
