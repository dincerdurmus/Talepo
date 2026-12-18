import { PurchaseMemory } from "@/components/panel/my-requests/BuyerReorder";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { archivedRequestIds, changeArchive } from "@/server/request/personal-archive";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { loadSavedPurchases } from "@/server/request/reorder";
import { PanelSplit } from "@/components/panel/trade/PanelSplit";
import { MyRequestCard, MyRequestRow } from "@/components/panel/my-requests/MyRequestCard";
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
import "@/components/panel/my-requests/my-requests.css";

export default async function MyRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ durum?: string; arsiv?: string; teklif?: string; gun?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = parseMyRequestsFilter(query.durum);
  const { companyId } = await getCompanyContextOptions();
  const archive = query.arsiv === "1";
  const waitingDays = !archive && filter === "active" && query.teklif === "bekleyen"
    ? ([7, 30, 90] as const).find((days) => String(days) === query.gun)
    : undefined;
  const [{ cards: allCards, hasOpenUrgentWithoutNudge }, purchases, ids] = await Promise.all([
    loadMyRequestsHome(user.id, waitingDays),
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
          waitingDays ? (
            <div className="trade-filters flex-wrap gap-2" data-testid="awaiting-offers">
              <p className="text-[15px] text-[#395c55]">
                Son {waitingDays} günde yayımlanan ve teklif bekleyen talepler ({visible.length})
              </p>
              <Link className="trade-secondary" href="/panel/taleplerim">Tüm talepleri göster</Link>
            </div>
          ) : archive ? (
            <div className="trade-filters">
              <Link className="trade-secondary" href="/panel/taleplerim">← Taleplerime dön</Link>
            </div>
          ) : (
            <MyRequestsFilterBar active={filter} counts={counts} />
          )
        }
      >
        {archive ? (
          <section aria-label="Kişisel arşivim">
            <h2 className="text-2xl font-[380] tracking-tight">Kişisel arşivim</h2>
            <p className="my-3 text-sm text-[#486360]">
              Arşiv yalnızca sizin listenizi değiştirir. Yazışma ve işlemler devam eder.
            </p>
            {visible.length === 0 ? <p>Arşiviniz boş.</p> : (
              <div className="grid items-start gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((request) => (
                  <MyRequestCard key={request.id} request={request} archived>
                    <ArchiveAction id={request.id} archive={false} />
                  </MyRequestCard>
                ))}
              </div>
            )}
          </section>
        ) : waitingDays && visible.length === 0 ? (
          <p role="status" className="py-8 text-center text-[#395c55]">
            Bu dönemde teklif bekleyen talebiniz kalmadı.
          </p>
        ) : visible.length === 0 ? (
          <MyRequestsEmpty filter={filter} totalCount={counts.all} />
        ) : (
          <PanelSplit
            key={waitingDays ?? filter}
            label="Taleplerim listesi"
            header={
              <span className="my-request-columns">
                <span>Talep</span><span>Süre</span><span className="text-right">Teklif</span>
              </span>
            }
            items={visible.map((request) => ({
              id: request.id,
              row: <MyRequestRow request={request} />,
              detail: (
                <MyRequestCard key={request.id} request={request}>
                  {["OFFER_SELECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].includes(request.status) && (
                    <ArchiveAction id={request.id} archive />
                  )}
                </MyRequestCard>
              ),
            }))}
          />
        )}
        {!archive && !waitingDays && purchases.length > 0 && (
          <div className="mt-5"><PurchaseMemory purchases={purchases} /></div>
        )}
        {!archive && visible.length > 0 && (
          <p data-testid="my-requests-boost-coming-soon" className="mt-5 text-[13px] text-[#486360]">
            {BOOST_COMING_SOON_NOTE}
          </p>
        )}
      </PanelMyRequestsHome>
    </>
  );
}

function ArchiveAction({ id, archive }: { id: string; archive: boolean }) {
  return (
    <form action={toggleArchive.bind(null, id, archive)} className="text-center">
      <button className="trade-secondary min-h-11" type="submit">
        {archive ? "Kişisel arşive taşı" : "Arşivden çıkar"}
      </button>
    </form>
  );
}

async function toggleArchive(id: string, archive: boolean) {
  "use server";
  const user = await requireUser();
  if (typeof id !== "string" || typeof archive !== "boolean") return;
  await changeArchive(user.id, id, archive);
  revalidatePath("/panel/taleplerim");
}
