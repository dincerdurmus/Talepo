import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { AdminLearnedRoutes } from "@/components/admin/AdminLearnedRoutes";
import { AdminShell } from "@/components/admin/AdminShell";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

export const dynamic = "force-dynamic";

/**
 * YAPAY ZEKÂDAN ÖĞRENİLENLER (kurucu, 2026-12-03). Kişilerin talep sayfasında
 * yapay zekânın önerdiği kategoriyi seçtiği ürün adları burada birikir; admin
 * onaylarsa kural motoru o adı bir daha yapay zekâya sormadan emin okur. Kapı
 * diğer admin sayfalarıyla aynı kalıptır: yetki + MFA, yoksa sayfa yokmuş gibi.
 */
export default async function AdminLearningPage() {
  let admin;
  try {
    admin = await requirePlatformAdmin("categories.manage");
  } catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) notFound();

  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="Yapay zekâdan öğrenilenler">
      <AdminLearnedRoutes />
    </AdminShell>
  );
}
