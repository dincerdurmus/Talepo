export type SayfamMetricKey = "requests" | "responses" | "messages";

export type SayfamFocusItem = {
  id: string;
  requestId: string;
  title: string;
  categorySlug: string | null;
  categoryName: string | null;
  coverImageUrl: string | null;
  /** Talebin konumu; Sayfam'daki aktif süreç şeridinde gezegen kapağını seçer. */
  city?: string | null;
  district?: string | null;
  kind?: import("./sayfam-focus").SayfamProcessKind;
  totalOffers?: number;
  statusLabel: string;
  detailLabel: string;
  href: string;
};

export type SayfamActivityItem = {
  type?: string;
  id: string;
  title: string;
  message: string;
  href: string;
  timeLabel: string;
  unread: boolean;
};

export type SayfamHomeData = {
  metrics: {
    activeRequests: number;
    actionRequiredOffers: number;
    unreadMessages: number;
  };
  unreadNotifications: number;
  focusItems: SayfamFocusItem[];
  activity: SayfamActivityItem[];
  heroHint: string;
};
