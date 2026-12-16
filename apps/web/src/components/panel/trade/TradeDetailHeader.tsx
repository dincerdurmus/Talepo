import Link from "next/link";
import type { ReactNode } from "react";

export function TradeDetailHeader({
  title, requestTitle, requestHref, city, district, navigation,
}: {
  title: string;
  requestTitle: string;
  requestHref: string;
  city?: string | null;
  district?: string | null;
  navigation: ReactNode;
}) {
  const place = [district, city].filter(Boolean).join(", ");
  return (
    <header className="trade-detail-heading">
      <nav aria-label="Teklif gezinme bağlantıları">{navigation}</nav>
      <div className="trade-detail-intro">
        <h1>
          <span className="neg-title-main">{title}</span>
          <span className="neg-title-compose">Karşı teklif</span>
          <span className="neg-title-review">Kabul öncesi kontrol</span>
        </h1>
        <Link href={requestHref} prefetch={false} className="trade-detail-request">
          <span>{requestTitle}</span>
          {place ? <span className="trade-detail-place">{place}</span> : null}
        </Link>
      </div>
    </header>
  );
}
