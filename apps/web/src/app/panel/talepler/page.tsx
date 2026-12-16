import type { Prisma } from "@/generated/prisma/client";
import { QuietHint } from "@/components/panel/QuietHint";
import Link from "next/link";
import { ArrowRight, PencilLine } from "lucide-react";

import { ExploreAutoRefresh } from "@/components/panel/ExploreAutoRefresh";
import { ExploreCategoryFilterBar } from "@/components/panel/ExploreCategoryFilterBar";
import { ExploreFilterUpsell } from "@/components/panel/ExploreFilterUpsell";
import { ExploreRequestCard, ExploreResults } from "@/components/panel/ExploreRequestCard";
import { InterestCategoryPicker } from "@/components/panel/InterestCategoryPicker";
import {
  ExploreTabLink,
  PanelExploreHome,
} from "@/components/panel/explore/PanelExploreHome";
import { ExploreLocationFilterFields } from "@/components/panel/explore/ExploreLocationFilterFields";
import { TrMoneyInput } from "@/components/ui/TrMoneyInput";
import { EmptyIllustration } from "@/components/visuals/EmptyIllustration";
import {
  evaluateDiscoveryFilter,
  hasCanonicalFilterSignal,
  parseDiscoveryProjection,
  validateCanonicalDiscoveryFilter,
  type CanonicalDiscoveryFilter,
} from "@/lib/discovery";
import {
  buildExploreFilterWhere,
  hasActiveAdvancedOnlyFilters,
  hasActiveExploreFilters,
  parseExploreFilters,
  stripAdvancedExploreFilters,
} from "@/lib/explore/category-filters";
import { parseInterestSlugs } from "@/lib/explore/interest-categories";
import { canMutateCompanyWorkspace } from "@/lib/membership/company-permissions";
import { stripContactInfo } from "@/lib/membership/contact-filter";
import { formatListingBudget } from "@/lib/visuals/category-visuals";
import { buildSupplierVisibilityFilter } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { assessCompanyProfileReadiness } from "@/lib/monetization/company-profile-readiness";
import { prisma } from "@/lib/prisma";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";
import { requireUser } from "@/server/auth/require-user";
import { attributedRequestDetailHref } from "@/server/offer/attributed-request-href";
import { batchMatchCompanyRequests } from "@/server/monetization/batch-matching";
import { loadFitProfile, readFreshFits, type FitOwner } from "@/server/ai/smart-match";
import { readServiceCategorySlugs } from "@/server/profile/service-categories";
import { orderBySmartFit, SMART_MATCH_REASON_FROM } from "@/server/ai/smart-match-core";
import { SmartMatchRefresher } from "@/components/panel/SmartMatchRefresher";
import { excludeSystemCategories } from "@/lib/request/raw-input";

type ExploreTab = "matched" | "all" | "newest";

function parseExploreTab(raw: string | undefined): ExploreTab {
  if (raw === "all") return "all";
  if (raw === "newest") return "newest";
  return "matched";
}

const requestListSelect = {
  id: true,
  title: true,
  city: true,
  district: true,
  isUrgent: true,
  isFeatured: true,
  publishedAt: true,
  createdAt: true,
  coverImageUrl: true,
  description: true,
  budgetMin: true,
  budgetMax: true,
  currency: true,
  discoveryProjection: true,
  category: { select: { name: true, slug: true } },
  _count: { select: { offers: true } },
} as const;

type RequestRow = {
  id: string;
  title: string;
  city: string | null;
  district: string | null;
  isUrgent: boolean;
  isFeatured: boolean;
  publishedAt: Date | null;
  createdAt: Date;
  coverImageUrl: string | null;
  description: string;
  budgetMin: { toString(): string } | null;
  budgetMax: { toString(): string } | null;
  currency: string;
  discoveryProjection?: unknown;
  category: { name: string; slug: string };
  _count: { offers: number };
  matchScore?: number | null;
  matchReason?: string | null;
  matchReasons?: string[] | null;
  discoveryMatchPath?: string | null;
};

/** Phase 3A — URL-derived canonical filter (URL is not SoT). */
function parseCanonicalFilterFromParams(
  params: Record<string, string | undefined>,
): CanonicalDiscoveryFilter | null {
  const leaf = params.taxonomyLeaf?.trim();
  const node = params.taxonomyNode?.trim();
  const leafExact = params.leafExact === "1" || params.leafExact === "true";
  if (!leaf && !node) return null;

  const raw: Record<string, unknown> = {
    version: 1,
    kind: "canonical_discovery_filter",
  };
  if (leaf) {
    raw.primaryLeafId = leaf;
    if (leafExact) raw.leafExact = true;
  }
  if (node) raw.taxonomyNodeIds = [node];

  const brand = params.brand?.trim();
  const excludedBrand = params.excludedBrand?.trim();
  if (brand || excludedBrand) {
    raw.attributes = brand ? { brand } : undefined;
    if (excludedBrand) raw.excluded = { brand: [excludedBrand] };
  }

  const validated = validateCanonicalDiscoveryFilter(raw);
  return validated.ok ? validated.filter : null;
}

function applyCanonicalDiscoveryPostFilter(
  rows: RequestRow[],
  filter: CanonicalDiscoveryFilter | null,
): RequestRow[] {
  if (!filter || !hasCanonicalFilterSignal(filter)) return rows;
  const out: RequestRow[] = [];
  for (const row of rows) {
    const projection = parseDiscoveryProjection(row.discoveryProjection);
    const result = evaluateDiscoveryFilter(projection, filter);
    if (!result.match) continue;
    out.push({
      ...row,
      discoveryMatchPath: result.path,
      matchReasons: [
        ...(row.matchReasons ?? []),
        result.path,
        ...result.reasons.slice(0, 2),
      ],
    });
  }
  return out;
}

const PAGE_SIZE = 50;

async function loadRequestPage(
  where: Prisma.RequestWhereInput,
  orderBy: Prisma.RequestOrderByWithRelationInput[],
  requestedPage: number,
  canonicalFilter: CanonicalDiscoveryFilter | null,
  companyId: string | null,
) {
  // Canonical criteria live in the projection. Filter before paging, using
  // only ids and projections until we know which cards to load.
  let ids: string[] | null = null;
  if (canonicalFilter && hasCanonicalFilterSignal(canonicalFilter)) {
    ids = [];
    let cursor: string | undefined;
    for (;;) {
      const batch: { id: string; discoveryProjection: unknown }[] = await prisma.request.findMany({
        where, orderBy, take: 250,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, discoveryProjection: true },
      });
      for (const row of batch) {
        if (evaluateDiscoveryFilter(parseDiscoveryProjection(row.discoveryProjection), canonicalFilter).match) {
          ids.push(row.id);
        }
      }
      if (batch.length < 250) break;
      cursor = batch[batch.length - 1]!.id;
    }
  }

  const total = ids?.length ?? await prisma.request.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const offset = (page - 1) * PAGE_SIZE;
  const rows = total ? await prisma.request.findMany({
    where: ids ? { AND: [where, { id: { in: ids.slice(offset, offset + PAGE_SIZE) } }] } : where,
    orderBy,
    skip: ids ? 0 : offset,
    take: PAGE_SIZE,
    select: {
      ...requestListSelect,
      ...(companyId ? {
        matches: { where: { companyId }, select: { score: true, matchReason: true } },
      } : {}),
    },
  }) : [];
  const cards = rows.map(({ matches, ...request }) => ({
    ...request,
    matchScore: matches?.[0]?.score,
    matchReason: matches?.[0]?.matchReason,
  }));
  return {
    requests: applyCanonicalDiscoveryPostFilter(cards, canonicalFilter),
    total, page, pageCount,
  };
}

export default async function ExploreRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  const params = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  ) as Record<string, string | undefined>;
  const requestedPage = Number(params.sayfa);
  const tab = parseExploreTab(params.tab);
  const requestedCategory = params.category?.trim() || "";
  const editingInterests = params.edit === "1";
  const fromRaw = params.from;
  const fromValue = Array.isArray(fromRaw) ? fromRaw[0] : fromRaw;
  const fromTakiplerim = fromValue === "takiplerim";
  const canonicalExploreFilter = parseCanonicalFilterFromParams(params);
  const taxonomyLeaf = params.taxonomyLeaf?.trim() || undefined;
  const taxonomyNode = params.taxonomyNode?.trim() || undefined;
  const leafExact = params.leafExact === "1" || params.leafExact === "true";

  /*
   * RENDER SALT-OKUNURDUR (KB-22 Dilim 2, 2026-08-28). Burada eskiden
   * `ensureEngineCategories()` (11 `Category.upsert`) ve aşağıda
   * `backfillMatchesForCompany()` çağrılıyordu. İkisi de provisioning/backfill
   * işidir; artık korumalı cron ve gerçek olay tetikleyicilerinde yürür.
   */

  const entitlements = await resolveEntitlements(
    user.id,
    await getCompanyContextOptions(),
  );
  const visibilityFilter = buildSupplierVisibilityFilter(entitlements);
  const hasUrgentPriority = entitlements.features.urgent_request_priority;
  const hasAdvancedFilters = entitlements.features.advanced_filters;
  const hasSmartMatching = entitlements.features.smart_matching;
  const hasSavedSearches = entitlements.features.saved_searches;
  const companyId =
    entitlements.subject.type === "company" ? entitlements.subject.id : null;

  const companyMeta = companyId
    ? await prisma.company.findFirst({
        where: { id: companyId, deletedAt: null },
        select: {
          id: true,
          name: true,
          city: true,
          description: true,
          _count: { select: { categories: true } },
        },
      })
    : null;

  const profileReadiness = companyMeta
    ? assessCompanyProfileReadiness({
        city: companyMeta.city,
        description: companyMeta.description,
        categoryCount: companyMeta._count.categories,
      })
    : null;

  const categories = excludeSystemCategories(
    await prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, name: true, slug: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  );

  const categoryFilter = categories.find(c => c.id === requestedCategory)?.slug ?? requestedCategory;

  // Interests are URL-only (`?interest=...`) — leaving the page clears them.
  /*
   * Kurucu, 2026-12-03 ("normal Pro olup firma olmayanlarda da çıksın"):
   * firması olmayan hesap hizmet kategorilerini profilinde kaydettiyse "Size
   * uygun" sekmesi adresinde seçim yokken onlarla açılır. Seçim yine adresten
   * değiştirilebilir; kaydedilmiş bir şey yoksa seçici eskisi gibi sorar.
   */
  /*
   * Firma hesabında firmanın hizmet kategorileri kendiliğinden seçilir
   * (kurucu, 2026-12-06: firma "Hangi kategoride arıyorsunuz?" diye
   * sorulmasın). Firmanın kategorisi yoksa seçici eskisi gibi sorar.
   */
  const explicitInterests = tab === "matched" && Boolean(params.interest?.trim());
  const useDefaultInterests = tab === "matched" && !editingInterests && !params.interest?.trim();
  const savedServiceSlugs =
    tab !== "matched" || useDefaultInterests
      ? companyId
        ? (
            await prisma.companyCategory.findMany({
              where: { companyId },
              select: { category: { select: { slug: true } } },
            })
          ).map((row) => row.category.slug)
        : await readServiceCategorySlugs(user.id)
      : [];
  const interestSlugs = savedServiceSlugs.length > 0 ? savedServiceSlugs : parseInterestSlugs(params.interest);
  const interestCategories = categories.filter((c) =>
    interestSlugs.includes(c.slug),
  );
  const interestCategoryIds = interestCategories.map((c) => c.id);
  const showInterestPicker =
    tab === "matched" && (editingInterests || interestCategoryIds.length === 0);

  const rawExploreFilters = parseExploreFilters(params, interestSlugs);
  const exploreFilters = hasAdvancedFilters
    ? rawExploreFilters
    : stripAdvancedExploreFilters(rawExploreFilters);
  const advancedFiltersAttempted =
    !hasAdvancedFilters && hasActiveAdvancedOnlyFilters(rawExploreFilters);
  const filterWhere = buildExploreFilterWhere(exploreFilters);
  const filtersActive = hasActiveExploreFilters(exploreFilters);
  const cityFilter = exploreFilters.city;
  const districtFilter = exploreFilters.district;

  const allFilterSlugs = categoryFilter ? [categoryFilter] : ([] as string[]);
  const rawAllFilters = parseExploreFilters(params, allFilterSlugs);
  const allExploreFilters = hasAdvancedFilters
    ? rawAllFilters
    : stripAdvancedExploreFilters(rawAllFilters);
  const allFilterWhere = buildExploreFilterWhere(allExploreFilters);

  const focusCategoryId = categories.find(
    (c) => c.slug === exploreFilters.focus,
  )?.id;
  // Narrow to focused category when field filters or explicit focus are set.
  const scopeMatchedToFocus =
    tab === "matched" && (Boolean(params.focus?.trim()) || exploreFilters.fields.length > 0);
  const matchedCategoryIds =
    scopeMatchedToFocus && focusCategoryId
      ? [focusCategoryId]
      : interestCategoryIds;

  const baseWhere: Prisma.RequestWhereInput = {
    deletedAt: null,
    isModerationHidden: false,
    createdById: { not: user.id },
    status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
    categoryPausedAt: null, category: { isActive: true },
    AND: [publicRequestExpiryFilter(), visibilityFilter],
  };

  // The default company feed also carries tentative matches outside its
  // saved categories. Explicit interests and focus always narrow the result.
  const categoryScope = { categoryId: { in: matchedCategoryIds } };
  const matchedWhere: Prisma.RequestWhereInput = {
    AND: [
      baseWhere,
      companyId && !explicitInterests && !scopeMatchedToFocus
        ? { OR: [categoryScope, { matches: { some: { companyId } } }] }
        : categoryScope,
      ...(tab === "matched" ? [filterWhere] : []),
    ],
  };
  const allWhere: Prisma.RequestWhereInput = {
    AND: [
      baseWhere, allFilterWhere,
      ...(categoryFilter ? [{ category: { slug: categoryFilter } }] : []),
    ],
  };

  // Keep all visibility predicates independent of filter AND/OR clauses.
  // Rank urgency before pagination and use the id to break timestamp ties.
  const orderBy: Prisma.RequestOrderByWithRelationInput[] = [];
  if (hasUrgentPriority) orderBy.push({ isUrgent: "desc" });
  if (tab !== "newest" || hasUrgentPriority) orderBy.push({ isFeatured: "desc" });
  orderBy.push({ publishedAt: "desc" }, { createdAt: "desc" }, { id: "desc" });
  const result = showInterestPicker
    ? { requests: [], total: 0, page: 1, pageCount: 1 }
    : await loadRequestPage(
        tab === "matched" ? matchedWhere : allWhere,
        orderBy,
        Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
        canonicalExploreFilter,
        tab === "matched" ? companyId : null,
      );
  let requests: RequestRow[] = result.requests;
  const matchedCount = tab === "matched" ? result.total
    : savedServiceSlugs.length && interestCategoryIds.length ? await prisma.request.count({ where: matchedWhere }) : 0;

  if (hasSmartMatching && companyId && requests.length > 0) {
    const matchMap = await batchMatchCompanyRequests(
      companyId,
      requests.map((r) => r.id),
    );
    requests = requests.map((row) => {
      const preview = matchMap.get(row.id);
      // The distribution score only routed this listing. Never reuse it as
      // a current profile score when a preference rules the listing out.
      if (!preview) return {
        ...row, matchScore: null,
        matchReason: row.matchReason?.startsWith("Olası kategori") ? row.matchReason : null,
      };
      return {
        ...row,
        matchScore: preview.score,
        matchReasons: preview.reasons,
        matchReason: preview.reasons[0] ?? row.matchReason,
      };
    });
    if (tab === "matched") {
      requests.sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
    }
  }

  /**
   * AKILLI EŞLEŞTİRME (kurucu, 2026-12-03): firma çalışma alanında firmaya,
   * firması olmayan Pro hesapta kişiye göre (Hakkımda, kayıtlı hizmet
   * kategorileri, takip kelimeleri). "Size uygun" sekmesinde yapay
   * zekânın hesapladığı uyum sırayı kurar; yalnız SIRALAR, hiçbir talep
   * düşmez (orderBySmartFit). Uyumu olmayanlar kurallı sıralarıyla arkada
   * kalır ve tarayıcı onları bir kez hesaplatır. Neden satırı yalnız güçlü
   * uyumda yazar. Firmanın aylık hakkından düşmez.
   */
  let smartFitReasons = new Map<string, string>();
  let smartMissingIds: string[] = [];
  const fitOwner: FitOwner = companyId ? { kind: "company", id: companyId } : { kind: "user", id: user.id };
  if (hasSmartMatching && tab === "matched" && requests.length > 0) {
    const fitProfile = await loadFitProfile(fitOwner);
    if (fitProfile?.rankable) {
      // Keep every listing visible. An older AI assessment cannot promote a
      // listing after the company pauses the category or changes its criteria.
      const candidates = companyId ? requests.filter(row => (row.matchScore ?? 0) > 0) : requests;
      const fits = await readFreshFits(fitOwner, fitProfile.profileHash, candidates);
      requests = orderBySmartFit(requests, fits);
      smartMissingIds = candidates.filter((row) => !fits.has(row.id)).map((row) => row.id);
      smartFitReasons = new Map(
        [...fits]
          .filter(([, fit]) => fit.score >= SMART_MATCH_REASON_FROM && fit.reason)
          .map(([id, fit]) => [id, fit.reason]),
      );
    }
  }

  // Smart scores reorder peers, but cannot push urgent listings below others.
  if (hasUrgentPriority) {
    requests.sort((a, b) => Number(b.isUrgent) - Number(a.isUrgent));
  }

  const interestLabels = interestCategories.map((c) => c.name);
  const interestOptions = interestCategories.map((c) => ({
    slug: c.slug,
    name: c.name,
  }));

  const clearMatchedFiltersHref = (() => {
    const q = new URLSearchParams();
    if (explicitInterests && interestSlugs.length > 0) {
      q.set("interest", interestSlugs.join(","));
    }
    if (fromTakiplerim) q.set("from", "takiplerim");
    const s = q.toString();
    return s ? `/panel/talepler?${s}` : "/panel/talepler";
  })();

  const editInterestsHref = (() => {
    const q = new URLSearchParams();
    q.set("edit", "1");
    if (interestSlugs.length > 0) {
      q.set("interest", interestSlugs.join(","));
    }
    if (fromTakiplerim) q.set("from", "takiplerim");
    return `/panel/talepler?${q.toString()}`;
  })();

  const pageHref = (page: number) => {
    const q = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key !== "sayfa" && value) q.set(key, value);
    }
    if (page > 1) q.set("sayfa", String(page));
    return q.size ? `/panel/talepler?${q}` : "/panel/talepler";
  };

  const tabHref = (next: ExploreTab) => {
    if (next === tab && !editingInterests) return pageHref(1);
    const q = new URLSearchParams();
    if (next === "all") q.set("tab", "all");
    if (next === "newest") q.set("tab", "newest");
    if (next === "all") {
      if (categoryFilter) q.set("category", categoryFilter);
      if (cityFilter) q.set("city", cityFilter);
      if (districtFilter) q.set("district", districtFilter);
      if (params.q?.trim()) q.set("q", params.q.trim());
    }
    if (fromTakiplerim) q.set("from", "takiplerim");
    const s = q.toString();
    return s ? `/panel/talepler?${s}` : "/panel/talepler";
  };

  const canWrite = !companyId || canMutateCompanyWorkspace(entitlements.companyRole);
  const searchFields: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value && !["q", "sayfa", "edit"].includes(key)) searchFields[key] = value;
  }
  if (showInterestPicker) searchFields.tab = "all";
  const filtered = Boolean(canonicalExploreFilter) || (tab === "matched"
    ? filtersActive || scopeMatchedToFocus
    : Boolean(categoryFilter) || hasActiveExploreFilters(allExploreFilters));
  const clearHref = tab === "matched" ? clearMatchedFiltersHref
    : `/panel/talepler?tab=${tab}${fromTakiplerim ? "&from=takiplerim" : ""}`;

  return (
    <>
      <ExploreAutoRefresh enabled={tab === "newest"} />
      <PanelExploreHome
        matchedCount={matchedCount}
        key={pageHref(result.page)}
        total={result.total}
        search={exploreFilters.q}
        searchFields={searchFields}
        filtered={filtered}
        clearHref={clearHref}
        showInterestPicker={showInterestPicker}
        corporate={Boolean(companyId)}
        tabs={
          <>
            <ExploreTabLink href={tabHref("matched")} active={tab === "matched"}>
              Size uygun
              {!showInterestPicker && matchedCount > 0 ? (
                <span>{matchedCount}</span>
              ) : null}
            </ExploreTabLink>
            <ExploreTabLink href={tabHref("all")} active={tab === "all"}>
              Tümü
            </ExploreTabLink>
            <ExploreTabLink href={tabHref("newest")} active={tab === "newest"}>
              En yeniler
              {tab === "newest" ? (
                <span
                  className="talepo-beacon-unread-dot"
                  aria-hidden
                />
              ) : null}
            </ExploreTabLink>
          </>
        }
        filters={
          <>
            {tab !== "matched" && (
              <div className="mb-5 space-y-3">
                <form
                  method="get"
                  className="flex flex-col gap-2 rounded-[1.35rem] border border-[#0f1f1d]/10 bg-white/80 p-3 lg:flex-row lg:flex-wrap lg:items-end"
                >
                  <input type="hidden" name="tab" value={tab} />
                  {hasAdvancedFilters && ["urgent", "budgetMin", "budgetMax", "since"].map(key =>
                    params[key] ? <input key={key} type="hidden" name={key} value={params[key]} /> : null)}
                  {fromTakiplerim ? (
                    <input type="hidden" name="from" value="takiplerim" />
                  ) : null}
                  {params.q?.trim() ? <input type="hidden" name="q" value={params.q.trim()} /> : null}
                  <label className="flex-1 text-xs font-semibold text-[#0f1f1d]/45">
                    Kategori
                    <select
                      name="category"
                      defaultValue={categoryFilter}
                      className="mt-1 h-11 w-full rounded-xl border border-[#0f1f1d]/10 bg-white px-3 text-sm text-[#0f1f1d] outline-none focus:border-[#0f1f1d]/30"
                    >
                      <option value="">Tüm kategoriler</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.slug}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <ExploreLocationFilterFields
                    key={`${cityFilter}|${districtFilter}`}
                    initialCities={cityFilter}
                    initialDistricts={districtFilter}
                  />
                  <button
                    type="submit"
                    className="h-11 rounded-xl bg-[#0f1f1d] px-5 text-sm font-semibold text-white transition hover:bg-black"
                  >
                    Filtrele
                  </button>
                </form>

                {hasAdvancedFilters && !categoryFilter ? (
                  <form
                    method="get"
                    className="rounded-[1.35rem] border border-[#0f1f1d]/10 bg-white/80 p-3"
                  >
                    <input type="hidden" name="tab" value={tab} />
                    {fromTakiplerim ? (
                      <input type="hidden" name="from" value="takiplerim" />
                    ) : null}
                    {cityFilter ? (
                      <input type="hidden" name="city" value={cityFilter} />
                    ) : null}
                    {districtFilter ? <input type="hidden" name="district" value={districtFilter} /> : null}
                    {params.q?.trim() ? <input type="hidden" name="q" value={params.q.trim()} /> : null}
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0f766e]">
                      Gelişmiş filtreler
                    </p>
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                      {hasUrgentPriority ? (
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-teal-900/70">
                          <input
                            type="checkbox"
                            name="urgent"
                            value="1"
                            defaultChecked={allExploreFilters.advanced.urgentOnly}
                            className="h-4 w-4 rounded border-teal-900/20 text-teal-700"
                          />
                          Sadece acil talepler
                        </label>
                      ) : null}
                      <label className="min-w-[7rem] flex-1 text-xs font-semibold text-teal-900/55 sm:max-w-[9rem]">
                        Min bütçe (₺)
                        <TrMoneyInput
                          name="budgetMin"
                          defaultValue={allExploreFilters.advanced.budgetMin}
                          placeholder="ör. 10.000"
                          className="mt-1 h-10 w-full rounded-xl border border-[#0f1f1d]/10 bg-white px-3 text-sm text-[#0f1f1d] outline-none focus:border-teal-600/50"
                        />
                      </label>
                      <label className="min-w-[7rem] flex-1 text-xs font-semibold text-teal-900/55 sm:max-w-[9rem]">
                        Max bütçe (₺)
                        <TrMoneyInput
                          name="budgetMax"
                          defaultValue={allExploreFilters.advanced.budgetMax}
                          placeholder="ör. 500.000"
                          className="mt-1 h-10 w-full rounded-xl border border-[#0f1f1d]/10 bg-white px-3 text-sm text-[#0f1f1d] outline-none focus:border-teal-600/50"
                        />
                      </label>
                      <label className="min-w-[8rem] flex-1 text-xs font-semibold text-teal-900/55 sm:max-w-[10rem]">
                        Yayın tarihi
                        <select
                          name="since"
                          defaultValue={
                            allExploreFilters.advanced.sinceDays != null
                              ? String(allExploreFilters.advanced.sinceDays)
                              : ""
                          }
                          className="mt-1 h-10 w-full rounded-xl border border-[#0f1f1d]/10 bg-white px-3 text-sm text-[#0f1f1d] outline-none focus:border-teal-600/50"
                        >
                          <option value="">Tüm zamanlar</option>
                          <option value="1">Son 24 saat</option>
                          <option value="7">Son 7 gün</option>
                          <option value="30">Son 30 gün</option>
                          <option value="90">Son 90 gün</option>
                        </select>
                      </label>
                      <button
                        type="submit"
                        className="h-10 rounded-xl bg-[#0f1f1d] px-4 text-sm font-semibold text-white transition hover:bg-black"
                      >
                        Uygula
                      </button>
                    </div>
                  </form>
                ) : !hasAdvancedFilters ? (
                  <ExploreFilterUpsell />
                ) : null}

                {categoryFilter ? (
                  <ExploreCategoryFilterBar
                    interestOptions={categories
                      .filter((c) => c.slug === categoryFilter)
                      .map((c) => ({ slug: c.slug, name: c.name }))}
                    filters={allExploreFilters}
                    hiddenFields={{
                      tab,
                      category: categoryFilter,
                      ...(fromTakiplerim ? { from: "takiplerim" } : {}),
                      ...(cityFilter ? { city: cityFilter } : {}),
                      ...(districtFilter ? { district: districtFilter } : {}),
                      ...(taxonomyLeaf ? { taxonomyLeaf } : {}),
                      ...(taxonomyNode ? { taxonomyNode } : {}),
                      ...(leafExact ? { leafExact: "1" } : {}),
                    }}
                    clearHref={`/panel/talepler?tab=${tab}&category=${encodeURIComponent(categoryFilter)}${fromTakiplerim ? "&from=takiplerim" : ""}${cityFilter ? `&city=${encodeURIComponent(cityFilter)}` : ""}${districtFilter ? `&district=${encodeURIComponent(districtFilter)}` : ""}`}
                    advancedFiltersEnabled={hasAdvancedFilters}
                    showUrgentFilter={hasUrgentPriority}
                    savedSearchesEnabled={hasSavedSearches}
                    city={cityFilter}
                    taxonomyLeaf={taxonomyLeaf}
                    taxonomyNode={taxonomyNode}
                    leafExact={leafExact}
                  />
                ) : null}
              </div>
            )}

            {tab === "matched" && !showInterestPicker && interestLabels.length > 0 ? (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[#0f1f1d]/45">
                    İlgi alanlarınız
                  </span>
                  {interestLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-[#0f1f1d]/8 bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#0f1f1d]"
                    >
                      {label}
                    </span>
                  ))}
                  <Link
                    href={editInterestsHref}
                    className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-teal-800 hover:underline"
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                    Değiştir
                  </Link>
                </div>
                <ExploreCategoryFilterBar
                  interestOptions={interestOptions}
                  filters={exploreFilters}
                  allInterests={!scopeMatchedToFocus && interestOptions.length > 1}
                  hiddenFields={{
                    ...(fromTakiplerim ? { from: "takiplerim" } : {}),
                    ...(districtFilter ? { district: districtFilter } : {}),
                    ...(taxonomyLeaf ? { taxonomyLeaf } : {}),
                    ...(taxonomyNode ? { taxonomyNode } : {}),
                    ...(leafExact ? { leafExact: "1" } : {}),
                  }}
                  clearHref={clearMatchedFiltersHref}
                  advancedFiltersEnabled={hasAdvancedFilters}
                  showUrgentFilter={hasUrgentPriority}
                  savedSearchesEnabled={hasSavedSearches}
                  city={cityFilter}
                  taxonomyLeaf={taxonomyLeaf}
                  taxonomyNode={taxonomyNode}
                  leafExact={leafExact}
                />
                {hasSmartMatching && profileReadiness && !profileReadiness.ready ? (
                  <div className="mb-4 rounded-[1.25rem] border border-[#0f1f1d]/8 bg-white/80 px-4 py-3 text-sm text-[#0f1f1d]/75">
                    Akıllı eşleştirme için firma profilinizi tamamlayın:{" "}
                    {profileReadiness.missing.join(", ")}.{" "}
                    <Link
                      href="/panel/firma"
                      className="font-semibold text-teal-800 underline-offset-2 hover:underline"
                    >
                      Firma profili
                    </Link>
                  </div>
                ) : null}
                {advancedFiltersAttempted ? (
                  <p className="mb-4 rounded-[1.25rem] border border-[#0f1f1d]/8 bg-white/80 px-3 py-2 text-xs text-[#0f1f1d]/70">
                    Gelişmiş filtre parametreleri Profesyonel planda geçerlidir; şu an
                    uygulanmadı.
                  </p>
                ) : null}
                {hasUrgentPriority ? (
                  <p className="mb-4 text-xs font-medium text-[#0f1f1d]/45">
                    Acil talepler listenizde öncelikli sıralanır.
                  </p>
                ) : null}
              </>
            ) : null}

          </>
        }
      >
        {showInterestPicker ? (
          <InterestCategoryPicker
            categories={categories.map((c) => ({
              slug: c.slug,
              name: c.name,
            }))}
            initialSelected={interestSlugs}
            preserveFrom={fromTakiplerim ? "takiplerim" : undefined}
          />
        ) : null}

        {tab === "newest" && requests.length > 0 ? (
          <p className="mb-3 text-xs font-medium text-[#0f1f1d]/45">
            En son yayınlanan açık talepler · yaklaşık 20 sn’de bir yenilenir
          </p>
        ) : null}

        {!showInterestPicker && !hasSavedSearches && (params.q?.trim() || categoryFilter)
          ? <QuietHint kind="track" search={JSON.stringify([params.q?.trim(),categoryFilter,companyId])}/>
          : !showInterestPicker && !entitlements.features.talepo_radar && !requests.length && !filtersActive && tab === "newest"
            ? <QuietHint kind="radar"/> : null}
        {!showInterestPicker && requests.length === 0 ? (
          <EmptyState
            variant={
              filtered
                ? "search"
                : tab === "newest"
                  ? "requests"
                  : "search"
            }
            title={
              filtered
                ? "Filtreye uyan talep yok"
                : tab === "matched"
                  ? "Bu kategorilerde henüz açık talep yok"
                  : tab === "newest"
                    ? "Henüz yayınlanmış talep yok"
                    : "Filtreye uyan talep yok"
            }
            body={
              filtered
                ? "Arama veya kategori filtrelerini gevşeterek tekrar deneyin."
                : tab === "matched"
                  ? "Yeni talepler düştükçe burada görünecek. İsterseniz kategorileri değiştirin veya En yeniler’e bakın."
                  : tab === "newest"
                    ? "Birisi talep yayınladığında anında burada listelenir."
                    : "Kategori, şehir veya alan filtrelerini değiştirerek tekrar deneyin."
            }
            actionHref={
              filtered
                ? clearHref
                : tab === "matched"
                  ? editInterestsHref
                  : tab === "newest"
                    ? fromTakiplerim
                      ? "/panel/talepler?from=takiplerim"
                      : "/panel/talepler"
                    : fromTakiplerim
                      ? "/panel/talepler?tab=newest&from=takiplerim"
                      : "/panel/talepler?tab=newest"
            }
            actionLabel={
              filtered
                ? "Filtreleri temizle"
                : tab === "matched"
                  ? "Kategorileri değiştir"
                  : tab === "newest"
                    ? "Size uygun’a dön"
                    : "En yenilere bak"
            }
          />
        ) : !showInterestPicker ? (
          <>
          {smartMissingIds.length > 0 ? <SmartMatchRefresher missingIds={smartMissingIds} /> : null}
          <ExploreResults ids={requests.map(request => request.id)}>
            {requests.map((request) => {
              const when = request.publishedAt ?? request.createdAt;
              return (
                <ExploreRequestCard
                  key={request.id}
                  id={request.id}
                  offerHref={canWrite ? attributedRequestDetailHref({
                    userId: user.id,
                    requestId: request.id,
                    source: "DISCOVERY",
                    pathSuffix: "/teklif",
                  }) : null}
                  href={attributedRequestDetailHref({
                    userId: user.id,
                    requestId: request.id,
                    source: "DISCOVERY",
                  })}
                  title={request.title}
                  categoryName={request.category.name}
                  categorySlug={request.category.slug}
                  city={request.city}
                  district={request.district}
                  coverImageUrl={request.coverImageUrl}
                  description={stripContactInfo(request.description).slice(0, 600)}
                  budget={formatListingBudget(request.budgetMin, request.budgetMax, request.currency) ?? "Belirtilmedi"}
                  offerCount={request._count.offers}
                  timeLabel={formatRelativeTime(when)}
                  isUrgent={request.isUrgent}
                  isFeatured={request.isFeatured}
                  isFresh={tab === "newest" && isFresh(when)}
                  matchReason={hasSmartMatching ? request.matchReason : null}
                  matchReasons={
                    hasSmartMatching ? (request.matchReasons ?? null) : null
                  }
                  matchScore={
                    hasSmartMatching ? (request.matchScore ?? null) : null
                  }
                  fitReason={smartFitReasons.get(request.id) ?? null}
                />
              );
            })}
          </ExploreResults>
          {result.pageCount > 1 ? (
            <nav aria-label="Talep sayfaları" className="mt-6 flex flex-wrap items-center justify-center gap-4 text-sm">
              {result.page > 1 ? (
                <Link href={pageHref(result.page - 1)} rel="prev" className="inline-flex min-h-11 items-center font-semibold text-teal-800 hover:underline">
                  Önceki
                </Link>
              ) : null}
              <span className="tabular-nums text-slate-600">
                {result.page} / {result.pageCount} · {result.total} talep
              </span>
              {result.page < result.pageCount ? (
                <Link href={pageHref(result.page + 1)} rel="next" className="inline-flex min-h-11 items-center font-semibold text-teal-800 hover:underline">
                  Sonraki
                </Link>
              ) : null}
            </nav>
          ) : null}
          </>
        ) : null}
      </PanelExploreHome>
    </>
  );
}

function EmptyState({
  variant = "search",
  title,
  body,
  actionHref,
  actionLabel,
}: {
  variant?: "requests" | "offers" | "search" | "inbox";
  title: string;
  body: string;
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <div className="rounded-[1.35rem] border border-[rgba(15,118,110,0.14)] bg-white px-6 py-10 text-center">
      <EmptyIllustration variant={variant} />
      <p className="mt-5 text-xl font-semibold tracking-tight text-[#0f1f1d]">
        {title}
      </p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#0f1f1d]/48">
        {body}
      </p>
      <Link
        href={actionHref}
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0f766e] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#115e59]"
      >
        {actionLabel}
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function formatShortDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
  }).format(date);
}

function formatRelativeTime(date: Date) {
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Az önce";
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} saat önce`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} gün önce`;
  return formatShortDate(date);
}

function isFresh(date: Date) {
  return Date.now() - date.getTime() < 60 * 60 * 1000;
}
