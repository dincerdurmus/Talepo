import Link from "next/link";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { canInvitePreviousSupplier, previousPurchase } from "@/server/request/reorder";
import { InvitePreviousSupplier } from "./BuyerReorder";

type Offer = {
  isModerationHidden: boolean;
  submittedAt: Date | null;
  validUntil: Date | null;
  status: string;
};

export async function PreviousPurchase({ requestId, userId, offers, offersHref }: {
  requestId: string; userId: string; offers?: Offer[]; offersHref?: string;
}) {
  const { companyId } = await getCompanyContextOptions();
  const prior = await previousPurchase({ userId, companyId: companyId ?? null }, requestId);
  if (!prior) return null;
  const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency: prior.currency });
  const firm = prior.company && !prior.company.deletedAt && prior.offer.companyId === prior.company.id
    ? prior.company : null;
  const now = new Date();
  const current = offers?.some((o) => !o.isModerationHidden &&
    o.submittedAt && ["SUBMITTED", "VIEWED"].includes(o.status) && (!o.validUntil || o.validUntil > now))
    ?? false;
  const canInvite = firm && offers && await canInvitePreviousSupplier(userId, requestId, firm.id);
  return (
    <section className="my-4 rounded-2xl border border-teal-900/10 bg-teal-50 px-5 py-4 text-sm leading-6 text-teal-950">
      <h2 className="font-semibold">
        Önceki alım · {prior.completedAt?.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}
        {prior.agreedPrice && ` · ${money.format(Number(prior.agreedPrice))}`}
      </h2>
      <p>{prior.agreedPrice ? "Önceki anlaşma tutarı yeni talebe eklenmez." : "Önceki anlaşma tutarı kayıtlı değil."}{" "}<Link className="font-semibold underline" href={`/panel/taleplerim/${prior.requestId}`}>Önceki talebi gör</Link></p>
      {current && offersHref && (
        <Link href={offersHref} className="font-semibold underline">Yeni tekliflerin fiyat, miktar ve teslim koşullarını karşılaştır</Link>
      )}
      {canInvite && <InvitePreviousSupplier requestId={requestId} name={firm.name} />}
    </section>
  );
}
