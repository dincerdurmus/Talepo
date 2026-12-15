import { Suspense } from "react";
import { passwordResetAvailable } from "@/server/email/email-transport";
import { LEGAL_ENTITY } from "@/lib/legal/company-info";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

export default function SifremiUnuttumPage() {
  return (
    <Suspense fallback={<main role="status" className="m-auto p-6">Form yükleniyor…</main>}>
      <ForgotPasswordForm available={passwordResetAvailable()} support={LEGAL_ENTITY.supportEmail} />
    </Suspense>
  );
}
