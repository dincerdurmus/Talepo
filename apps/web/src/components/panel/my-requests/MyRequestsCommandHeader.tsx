import { Plus } from "lucide-react";
import Link from "next/link";

import {
  myRequestBannerExpiredCopy,
  myRequestBannerMixCopy,
  myRequestBannerTotalLabel,
  type MyRequestBannerSummary,
} from "@/lib/panel/my-requests-surface";

export function MyRequestsCommandHeader({ banner }: { banner: MyRequestBannerSummary }) {
  return (
    <header className="trade-heading talepo-my-requests-banner" aria-label="KİŞİSEL TALEP MERKEZİ">
      <h1>Taleplerim</h1>
      <p className="sr-only">
        {banner.totalCount === 0
          ? "İlk talebini oluşturarak başlayabilirsin."
          : [
              "Oluşturduğun talepleri ve süreç durumlarını tek yerden takip et.",
              myRequestBannerTotalLabel(banner.totalCount),
              myRequestBannerMixCopy(banner.activeCount, banner.concludedCount),
              myRequestBannerExpiredCopy(banner.expiredCount),
            ].filter(Boolean).join(" ")}
      </p>
      <Link className="trade-primary" href="/talep">
        <Plus size={17} strokeWidth={1.5} aria-hidden /> Yeni talep
      </Link>
    </header>
  );
}
