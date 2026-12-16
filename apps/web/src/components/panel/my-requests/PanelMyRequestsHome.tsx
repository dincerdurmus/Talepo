import Link from "next/link";
import type { ReactNode } from "react";

import { MyRequestsCommandHeader } from "@/components/panel/my-requests/MyRequestsCommandHeader";
import { EmptyIllustration } from "@/components/visuals/EmptyIllustration";
import {
  MY_REQUEST_FILTER_EMPTY,
  type MyRequestBannerSummary,
  type MyRequestFilter,
} from "@/lib/panel/my-requests-surface";

type PanelMyRequestsHomeProps = {
  banner: MyRequestBannerSummary;
  filterBar: ReactNode;
  children: ReactNode;
};

export function PanelMyRequestsHome({
  banner,
  filterBar,
  children,
}: PanelMyRequestsHomeProps) {
  return (
    <div className="talepo-my-requests">
      <MyRequestsCommandHeader banner={banner} />
      {filterBar}
      {children}
    </div>
  );
}

export function MyRequestsEmpty({
  filter,
  totalCount,
}: {
  filter: MyRequestFilter;
  totalCount: number;
}) {
  const isAll = filter === "all";
  return (
    <section className="rounded-[1.35rem] border border-[#0f1f1d]/8 bg-white px-6 py-12 text-center sm:px-10 sm:py-14">
      {isAll && totalCount === 0 ? (
        <EmptyIllustration variant="requests" />
      ) : null}
      <h2
        className={`text-xl font-[420] tracking-tight text-[#0f1f1d] ${
          isAll && totalCount === 0 ? "mt-6" : ""
        }`}
      >
        {isAll ? "Henüz talebiniz yok" : "Bu filtrede talep yok"}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#486360]">
        {isAll
          ? "İhtiyacınızı yazın, Talepo talebinizi yayına hazırlasın."
          : MY_REQUEST_FILTER_EMPTY[filter]}
      </p>
      {isAll || totalCount === 0 ? (
        <Link
          href="/talep"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0f766e] px-5 text-sm font-[420] text-white transition hover:bg-[#115e59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40"
        >
          Yeni talep
        </Link>
      ) : (
        <Link
          href="/panel/taleplerim"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl border border-[#0f1f1d]/10 bg-white px-5 text-sm font-[420] text-[#0f1f1d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f1f1d]/30"
        >
          Tüm talepleri göster
        </Link>
      )}
    </section>
  );
}
