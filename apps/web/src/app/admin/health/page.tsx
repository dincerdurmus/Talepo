import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { HealthCenter } from "@/components/admin/HealthCenter";
import { AdminShell } from "@/components/admin/AdminShell";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import {
  PlatformAuthorizationError,
  requirePlatformAdmin,
} from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

export const dynamic = "force-dynamic";

/**
 * SAYFA KAPISI (CLAUDE_PRODUCT_IMPROVEMENT, 2026-08-31).
 *
 * Ölçüldü: bütün admin sayfaları `requirePlatformAdmin` + MFA + `notFound`
 * kalıbını kullanırken bu sayfa KORUMASIZDI — API verisi sızmıyordu (route
 * kendi kapısını taşıyor) ama admin kabuğu herkese çiziliyor, yetkisiz
 * kullanıcı Talepo operasyon panelinin varlığını ve düzenini görüyordu.
 * Kapı diğer admin sayfalarıyla AYNI kalıptır; ikinci bir yetki sistemi
 * kurulmadı.
 */
export default async function AdminHealthPage() {
  let admin;
  try {
    admin = await requirePlatformAdmin("analytics.view");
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

  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="Platform sağlığı">
      <HealthCenter />
    </AdminShell>
  );
}
