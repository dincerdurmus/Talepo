/** Published-request cohorts. Offer counts include subsequent replies to these requests. */
export type OfferGroup = {
  label: string;
  published: number;
  covered: number;
  offers: number;
  medianFirstOfferMinutes: number | null;
};

export type OfferPerformance = {
  threeSellers: number;
  confirmedDeals: number;
  buyers: number;
  repeatBuyers: number;
  covered: number;
  medianFirstOfferMinutes: number | null;
  byCategory: OfferGroup[];
  byCity: OfferGroup[];
};

export type OfferQueue = "all" | "noOffer" | "zeroReach";

export type OfferQueueItem = {
  id: string;
  requestNumber: number | null;
  title: string | null;
  categoryName: string;
  city: string | null;
  publishedAt: string;
  matchedCompanies: number;
  views: number | null;
  offers: number;
  offeringCompanies: number;
  individualOffers: number;
  firstOfferMinutes: number | null;
  reason: string;
};

export type OfferQueueResponse = {
  ok: true;
  queue: OfferQueue;
  page: number;
  pageSize: number;
  total: number;
  items: OfferQueueItem[];
};
