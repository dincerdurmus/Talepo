import Link from "next/link";
import { Compass, Inbox, Layers, MessageCircle, Plus } from "lucide-react";

import { PlanBadge } from "@/components/panel/PlanBadge";
import type { PlanTierId } from "@/lib/membership/plans";
import { SAYFAM_UNAVAILABLE_HINT } from "@/lib/panel/sayfam-focus";
import type { SayfamHomeData } from "@/lib/panel/sayfam-home-types";

import { PanelSayfamActivityFeed } from "./PanelSayfamActivityFeed";
import { PanelSayfamSpotlightCarousel } from "./PanelSayfamSpotlightCarousel";
import { CardHeading, SummaryMetrics, Welcome } from "./SayfamSummary";

type PanelSayfamHomeProps = {
  firstName: string | null;
  planTier: PlanTierId;
  planLabel: string;
  supplierHref: string;
  home: SayfamHomeData;
};

function summaryHint(home: SayfamHomeData): string {
  const { activeRequests, actionRequiredOffers, unreadMessages } = home.metrics;
  if (actionRequiredOffers > 0) {
    const only = home.focusItems.length === 1 ? home.focusItems[0] : null;
    const prefix = only?.kind === "action_required" && only.title.length <= 42
      ? `“${only.title}” için `
      : "";
    return `${prefix}${actionRequiredOffers} teklif yanıtınızı bekliyor.`;
  }
  if (unreadMessages > 0) return `${unreadMessages} okunmamış mesajınız var.`;
  if (activeRequests === 1 && home.focusItems[0]?.kind === "awaiting_offers") {
    return "Talebiniz yayında. Gelen teklifleri burada göreceksiniz.";
  }
  if (activeRequests === 0 && home.heroHint !== SAYFAM_UNAVAILABLE_HINT) {
    return "İhtiyacınızı yazın, ayrıntıları Maira ile netleştirin.";
  }
  return home.heroHint;
}

export function PanelSayfamHome({
  firstName, planTier, planLabel, supplierHref, home,
}: PanelSayfamHomeProps) {
  const { activeRequests, actionRequiredOffers, unreadMessages } = home.metrics;
  const unavailable = home.heroHint === SAYFAM_UNAVAILABLE_HINT;
  return (
    <div className="sf-home">
      <Welcome greeting={firstName ? `Merhaba, ${firstName}` : "Merhaba"} hint={summaryHint(home)}>
        <Link href={supplierHref}><Compass size={18} aria-hidden /> Talepleri keşfet</Link>
        <Link href="/talep" className="sf-primary"><Plus size={19} aria-hidden /> Yeni talep</Link>
      </Welcome>
      {!unavailable && (
        <>
          <SummaryMetrics items={[
            { label: "Aktif talep", value: activeRequests, href: "/panel/taleplerim", icon: Layers },
            { label: "Yanıt bekleyen teklif", value: actionRequiredOffers, href: "/panel/gelen-teklifler", icon: Inbox, highlight: actionRequiredOffers > 0 },
            { label: "Okunmamış mesaj", value: unreadMessages, href: "/panel/mesajlar", icon: MessageCircle },
          ]} />
          <div className="sf-dashboard">
            <section className="sf-card">
              <CardHeading title="Aktif taleplerim" href="/panel/taleplerim" />
              <PanelSayfamSpotlightCarousel items={home.focusItems} />
            </section>
            <PanelSayfamActivityFeed items={home.activity} unreadCount={home.unreadNotifications} />
          </div>
        </>
      )}
      <div className="sf-plan" title={`Talepo · ${planLabel}`}>
        <PlanBadge planTier={planTier} planLabel={planLabel} linked />
      </div>
    </div>
  );
}
