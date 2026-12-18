import { Suspense } from "react";
import { StatusSurface } from "@/components/auth/StatusSurface";
import { passwordResetAvailable } from "@/server/email/email-transport";
import { LEGAL_ENTITY } from "@/lib/legal/company-info";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

export default function SifremiUnuttumPage() {
  return (
    <Suspense fallback={<StatusSurface title="Form yükleniyor…" />}>
      <ForgotPasswordForm available={passwordResetAvailable()} support={LEGAL_ENTITY.supportEmail} />
    </Suspense>
  );
}
