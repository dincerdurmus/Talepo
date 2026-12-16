import type { ReactNode } from "react";

export function OfferInboxToolbar({ filters, action }: { filters: ReactNode; action?: ReactNode }) {
  return <>{filters}{action}</>;
}
