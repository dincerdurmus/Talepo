import { PurchaseMemory } from "@/components/panel/my-requests/BuyerReorder";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { archivedRequestIds, changeArchive } from "@/server/request/personal-archive";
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
  searchParams: Promise<{ durum?: string; arsiv?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = parseMyRequestsFilter(query.durum);
  const { companyId } = await getCompanyContextOptions();
  const archive = query.arsiv === "1";
  const [{ cards: allCards, hasOpenUrgentWithoutNudge }, purchases, ids] = await Promise.all([
    loadMyRequestsHome(user.id),
    loadSavedPurchases({ userId: user.id, companyId: companyId ?? null }),
    archivedRequestIds(user.id),
  ]);
  const cards = allCards.filter(card => archive === ids.has(card.id));
  const counts = countMyRequestFilters(cards);
  const visible = archive ? cards : filterMyRequests(cards, filter);

  return (
    <>
      <UrgentNoOfferNudgePoller enabled={hasOpenUrgentWithoutNudge} />
      <PanelMyRequestsHome
        banner={summarizeMyRequestBanner(cards)}
        filterBar={
          counts.all > 0 && !archive ? (
            <MyRequestsFilterBar active={filter} counts={counts} />
          ) : null
        }
      >
        {!archive && <PurchaseMemory purchases={purchases} />}
        {(archive || ids.size > 0) && (
          <Link className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline"
            href={archive ? "/panel/taleplerim" : "/panel/taleplerim?arsiv=1"}>
            {archive ? "← Taleplerime dön" : "Kişisel arşivim"}
          </Link>
        )}
        {archive && <p className="text-sm">Arşiv yalnızca sizin listenizi değiştirir. Yazışma ve işlemler devam eder.</p>}
        {visible.length === 0 ? (
          archive ? <p>Arşiviniz boş.</p> : <MyRequestsEmpty filter={filter} totalCount={counts.all} />
        ) : (
          <section className="grid gap-4" aria-label="Taleplerim listesi">
            <p data-testid="my-requests-boost-coming-soon" className="text-[13px] text-[#0f1f1d]/60">
              {BOOST_COMING_SOON_NOTE}
            </p>
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((request) => (
                <div key={request.id}>
                  <MyRequestCard request={request} />
                  {(archive || ["OFFER_SELECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(request.status)) && (
                    <form action={toggleArchive.bind(null, request.id, !archive)}>
                      <button className="min-h-11 text-sm text-teal-800 underline" type="submit">
                        {archive ? "Arşivden çıkar" : "Kişisel arşive taşı"}
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </PanelMyRequestsHome>
    </>
  );
}

async function toggleArchive(id: string, archive: boolean) {
  "use server";
  const user = await requireUser();
  if (typeof id !== "string" || typeof archive !== "boolean") return;
  await changeArchive(user.id, id, archive);
  revalidatePath("/panel/taleplerim");
}
