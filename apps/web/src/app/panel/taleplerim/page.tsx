import { PurchaseMemory } from "@/components/panel/my-requests/BuyerReorder";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { loadSavedPurchases } from "@/server/request/reorder";
import { MyRequestCard } from "@/components/panel/my-requests/MyRequestCard";
import { MyRequestsFilterBar } from "@/components/panel/my-requests/MyRequestsFilterBar";
import {
  MyRequestsEmpty,
  PanelMyRequestsHome,
} from "@/components/panel/my-requests/PanelMyRequestsHome";
import { UrgentNoOfferNudgePoller } from "@/components/panel/UrgentNoOfferNudgePoller";
import { loadMyRequestsHome } from "@/lib/panel/my-requests-home-data";
import {
  countMyRequestFilters,
  filterMyRequests,
  parseMyRequestsFilter,
  summarizeMyRequestBanner,
} from "@/lib/panel/my-requests-surface";
import { BOOST_COMING_SOON_NOTE } from "@/lib/request/publish-result-status";
import { requireUser } from "@/server/auth/require-user";

export default async function MyRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = parseMyRequestsFilter(query.durum);
  const { companyId } = await getCompanyContextOptions();
  const [{ cards, hasOpenUrgentWithoutNudge }, purchases] = await Promise.all([
    loadMyRequestsHome(user.id),
    loadSavedPurchases({ userId: user.id, companyId: companyId ?? null }),
  ]);
  const counts = countMyRequestFilters(cards);
  const visible = filterMyRequests(cards, filter);

  return (
    <>
      <UrgentNoOfferNudgePoller enabled={hasOpenUrgentWithoutNudge} />
      <PanelMyRequestsHome
        banner={summarizeMyRequestBanner(cards)}
        filterBar={
          counts.all > 0 ? (
            <MyRequestsFilterBar active={filter} counts={counts} />
          ) : null
        }
      >
        <PurchaseMemory purchases={purchases} />
        {visible.length === 0 ? (
          <MyRequestsEmpty filter={filter} totalCount={counts.all} />
        ) : (
          <section className="grid gap-4" aria-label="Taleplerim listesi">
            <p data-testid="my-requests-boost-coming-soon" className="text-[13px] text-[#0f1f1d]/60">
              {BOOST_COMING_SOON_NOTE}
            </p>
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((request) => (
                <MyRequestCard key={request.id} request={request} />
              ))}
            </div>
          </section>
        )}
      </PanelMyRequestsHome>
    </>
  );
}
