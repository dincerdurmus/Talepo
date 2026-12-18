import type { LucideIcon } from "lucide-react";
import { Boxes, Users } from "lucide-react";
import { toolCard, toolGlyph, toolText, toolTitle } from "./WorkspaceTools";

import {
  EXTRA_SEAT_ADDON,
  HIDDEN_INVENTORY_ADDON,
  formatAddonDisplayPriceLine,
} from "@/lib/membership/company-addon-policy";

type AddonOffer = {
  title: string;
  description: string;
  displayPriceLabel: string;
  purchaseCtaLabel: string;
  checkoutEnabled: boolean;
  priceTry: number | null;
};

export function ExtraSeatOfferCard({
  kicker = "Firma eklentisi",
}: {
  kicker?: string;
}) {
  return (
    <CompanyAddonOfferCard
      addon={EXTRA_SEAT_ADDON}
      icon={Users}
      kicker={kicker}
    />
  );
}

export function HiddenInventoryOfferCard({
  kicker = "Ücretli firma eklentisi",
}: {
  kicker?: string;
}) {
  return (
    <CompanyAddonOfferCard
      addon={HIDDEN_INVENTORY_ADDON}
      icon={Boxes}
      kicker={kicker}
    />
  );
}

function CompanyAddonOfferCard({
  addon,
  icon: Icon,
  kicker,
}: {
  addon: AddonOffer;
  icon: LucideIcon;
  kicker: string;
}) {
  const priceLine = formatAddonDisplayPriceLine(addon.displayPriceLabel);
  const ctaDisabled = !addon.checkoutEnabled || addon.priceTry == null;

  return (
    <article className={`${toolCard} flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-8`}>
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span className={toolGlyph}><Icon size={22} strokeWidth={1.65} aria-hidden /></span>
          <div>
            <p className="mb-1 text-sm text-[#4b6863]">{kicker}</p>
            <h2 className={toolTitle}>{addon.title}</h2>
          </div>
        </div>
        <p className={`mt-3 max-w-lg ${toolText}`}>{addon.description}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#d9e6e2] pt-4 md:flex-col md:items-end md:border-0 md:pt-0">
        <p className="text-sm font-medium text-[#12483f]">{priceLine}</p>
        <button
          type="button"
          disabled={ctaDisabled}
          title={addon.purchaseCtaLabel}
          className="inline-flex min-h-11 items-center rounded-full bg-[#e8f2ef] px-4 text-sm text-[#42615b] disabled:cursor-not-allowed"
        >
          {addon.purchaseCtaLabel}
        </button>
      </div>
    </article>
  );
}
