import Link from "next/link";

import { buildIncomingRequestWorkspacePath } from "@/lib/offer/incoming-offer-inbox";

type IncomingOffersTransitionCardProps = {
  requestId: string;
  offerCount: number;
};

export function IncomingOffersTransitionCard({
  requestId,
  offerCount,
}: IncomingOffersTransitionCardProps) {
  const href = buildIncomingRequestWorkspacePath({ requestId });
  return (
    <Link
      href={href}
      prefetch={false}
      className={offerCount > 0 ? "trade-primary" : "trade-secondary"}
      title={offerCount > 0 ? "Teklifleri incele" : "Henüz teklif gelmedi"}
    >
      {offerCount > 0 ? `${offerCount} teklifi incele` : "Gelen teklifleri aç"}
    </Link>
  );
}
