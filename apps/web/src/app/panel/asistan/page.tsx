import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Crown } from "lucide-react";

import { WorkspaceHeading, toolAction, toolCard, toolGlyph, toolText, toolTitle } from "@/components/panel/WorkspaceTools";
import { AiAssistantPanel } from "@/components/panel/AiAssistantPanel";
import { listAssistantRequests } from "@/lib/ai/list-assistant-requests";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { requireUser } from "@/server/auth/require-user";

export default async function AiAssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[]; request?: string | string[] }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const entitlements = await resolveEntitlements(
    user.id,
    await getCompanyContextOptions(),
  );

  const allowed =
    entitlements.features.ai_offer_assistant ||
    entitlements.features.advanced_ai_pricing;

  const initialRequestId = typeof params.request === "string" ? params.request.trim() || null : null;
  const initialTab = params.tab === "fiyat" ? "pricing" : "draft";

  if (!allowed) {
    return (
      <>
        <WorkspaceHeading title="Teklif taslağı" />
        <div className={toolCard}>
          <span className={toolGlyph}><Crown size={22} aria-hidden /></span>
          <h2 className={`mt-4 ${toolTitle}`}>
            Teklif taslağı Profesyonel üyeliğe dahil
          </h2>
          <p className={`mt-2 max-w-xl ${toolText}`}>
            Bir talep seçerek teklif metni hazırlayabilirsiniz.
            Taslak ve fiyat tahmini önceden tanımlı kurallara dayanır.
          </p>
          <Link href="/panel/plan" className={`mt-5 ${toolAction}`}>
            Planları gör <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
      </>
    );
  }

  // Look up a deep link using the same visibility rules as the open request list.
  const initialRequests = await listAssistantRequests(user.id, initialRequestId);
  if (Array.isArray(params.request) || (initialRequestId && !initialRequests.length)) {
    return (
      <section>
        <WorkspaceHeading title="Talep kullanılamıyor">
          Talep artık teklif almıyor veya bu hesapla görüntülenemiyor.
        </WorkspaceHeading>
        <Link href="/panel/talepler" className={toolAction}>
          Açık taleplere dön
        </Link>
      </section>
    );
  }

  return (
    <>
      <WorkspaceHeading
        title="Teklif taslağı"
        link={initialRequestId ? undefined : { href: "/panel/talepler", label: "Talepleri gör" }}
      >
        Fiyat aralığı, kategori ve miktara göre hesaplanan bir tahmindir.
        Güncel piyasa verisi veya yapay zekâ kullanılmaz.
      </WorkspaceHeading>

      <Suspense fallback={<p role="status" className={toolText}>Asistan yükleniyor…</p>}>
        <AiAssistantPanel
          key={`${initialRequestId ?? "default"}:${initialTab}`}
          hasOfferAssistant={entitlements.features.ai_offer_assistant}
          hasAdvancedPricing={entitlements.features.advanced_ai_pricing}
          initialRequests={initialRequests}
          initialRequestId={initialRequestId}
          initialTab={initialTab}
        />
      </Suspense>
    </>
  );
}
