import type { WorkspacePerformanceMetrics } from "@/lib/monetization/types";

export type AnalysisRoleView = "overview" | "buyer" | "seller";

export type AnalysisNextStep = {
  title: string;
  body: string;
  href: string;
  cta: string;
};

export const ANALYSIS_ROLE_TABS: {
  id: AnalysisRoleView;
  label: string;
}[] = [
  { id: "overview", label: "Genel" },
  { id: "buyer", label: "Alıcı" },
  { id: "seller", label: "Satıcı" },
];

export function analysisWorkspaceCopy(input: {
  kind: "user" | "company";
  companyName: string | null;
}): string {
  if (input.kind === "company") {
    return input.companyName?.trim() || "Firma çalışma alanı";
  }
  return "Kişisel çalışma alanı";
}

/** Only actionable open requests. Completed, expired or paused requests can also have zero offers. */
export function resolveAnalysisNextStep(
  metrics: WorkspacePerformanceMetrics | null,
  role: AnalysisRoleView,
  range: 7 | 30 | 90,
): AnalysisNextStep | null {
  const waiting = metrics?.requests?.awaitingOffers;
  if (role === "seller" || metrics?.scope !== "personal" || !waiting) return null;
  return {
    title: `${waiting} talebiniz teklif bekliyor.`,
    body: "Bütçeyi ve teslim tarihini kontrol edin. Gerekirse talebinizi düzenleyin.",
    href: `/panel/taleplerim?durum=aktif&teklif=bekleyen&gun=${range}`,
    cta: "Talepleri incele",
  };
}

export type AnalysisFlowStep = {
  key: string;
  label: string;
  value: number;
  href: string;
};

export function buyerFlowSteps(
  metrics: WorkspacePerformanceMetrics,
): AnalysisFlowStep[] | null {
  if (!metrics.requests) return null;
  const r = metrics.requests;
  return [
    { key: "request", label: "Talep", value: r.published, href: "/panel/taleplerim" },
    {
      key: "offer",
      label: "Teklif",
      value: r.totalOffersReceived,
      href: "/panel/gelen-teklifler",
    },
    {
      key: "result",
      label: "Sonuç",
      value: r.acceptedOutcome,
      href: "/panel/gelen-teklifler",
    },
  ];
}

export function sellerFlowSteps(
  metrics: WorkspacePerformanceMetrics,
  negotiatedCompleted?: number | null,
): AnalysisFlowStep[] {
  const o = metrics.offers;
  const middle =
    negotiatedCompleted != null
      ? {
          key: "wait",
          label: "Pazarlık",
          value: negotiatedCompleted,
          href: "/panel/teklifler",
        }
      : {
          key: "wait",
          label: "Bekleyen",
          value: o.pending,
          href: "/panel/teklifler",
        };
  return [
    { key: "offer", label: "Teklif", value: o.submitted, href: "/panel/teklifler" },
    middle,
    {
      key: "result",
      label: "Sonuç",
      value: o.completedTransactions,
      href: "/panel/teklifler",
    },
  ];
}

export function displayEmptyMetric(value: string | number): string | number {
  return value === "—" ? "Veri yok" : value;
}
