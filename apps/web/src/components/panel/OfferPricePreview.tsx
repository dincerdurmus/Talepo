import { PackageOpen } from "lucide-react";
import type { OfferCost } from "@/lib/offer/offer-cost";
import { offerUnitLabel, quoteAmount } from "@/lib/offer/offer-price-preview";

export function OfferPricePreview({
  title, currency, amount, cost, days, responseTime, unitWithoutQuantity,
}: {
  title?: string;
  currency: string;
  amount: number;
  cost?: OfferCost | null;
  days: number | null;
  responseTime: boolean;
  unitWithoutQuantity?: boolean;
}) {
  const amountCents = cost?.amountCents ?? Math.round(amount * 100);
  const quantity = cost?.terms.quantity;
  const delivery = days && Number.isInteger(days) && days > 0 && days <= 2_147_483_647
    ? days.toLocaleString("tr-TR") + (responseTime ? " günde yanıt" : " günde teslim") : null;
  const unitLabel = cost ? offerUnitLabel(cost) : null;
  const hasExtras = cost && cost.subtotalCents !== cost.amountCents;
  const subtitle = [unitLabel, delivery].filter(Boolean).join(" · ");
  const help = cost ? "Birim fiyat için miktarı girin."
    : Number.isFinite(amount) ? "Gönderilen teklif tutarı"
    : "Fiyatı girince toplamı burada göreceksiniz.";
  return (
    <section
      aria-label="Teklif tutarı"
      aria-live="polite"
      aria-atomic="true"
      data-testid="offer-price-preview"
      className="relative flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-[21px] bg-[linear-gradient(150deg,#0b4940,#032b26_76%)] px-5 py-[15px] text-white lg:rounded-[24px] lg:px-7 lg:py-6"
    >
      <div aria-hidden className="pointer-events-none absolute -right-32 -top-44 h-72 w-72 rounded-full bg-[repeating-radial-gradient(circle,transparent_0_23px,rgba(129,245,216,.16)_23px_24px)]" />
      <div className="relative min-w-0 [overflow-wrap:anywhere]">
        <p className="text-[13px] leading-5 text-[#d4ede5] lg:text-sm">
          {title || "Teklifiniz"}
          {quantity ? " · " + quantity.toLocaleString("tr-TR") + " " + cost.terms.unit : ""}
        </p>
        <p className="my-1 text-[clamp(1.65rem,8.8vw,2.5rem)] font-[395] leading-[1.22] tracking-[-.052em] tabular-nums">
          {Number.isFinite(amountCents) && amountCents > 0 ? quoteAmount(amountCents, currency) : "—"}
        </p>
        <p className="text-[13px] leading-5 text-[#d4ede5] lg:text-sm">
          {unitWithoutQuantity ? "Toplamı görmek için miktarı girin." : subtitle || help}
        </p>
        {cost && (hasExtras || !cost.chargesKnown) ? (
          <p className="mt-1 text-xs leading-4 text-[#c3e6dd]">
            {hasExtras && "Ek ücretler öncesi " + quoteAmount(cost.subtotalCents, currency) + ". "}
            {cost.chargesKnown ? "KDV ve nakliye dahil." : "Belirsiz ücretler toplama eklenmedi."}
          </p>
        ) : null}
      </div>
      <PackageOpen aria-hidden className="relative size-8 shrink-0 text-[#83f4d9] max-[360px]:hidden lg:size-10" strokeWidth={1.5} />
    </section>
  );
}
