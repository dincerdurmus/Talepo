export const ADMIN_HEALTH_LABELS: Record<string, string> = {
  newUsers: "Yeni kullanıcı", companyRegistrations: "Firma kayıtları", companyClosures: "Firma kapatmaları",
  published: "Yayınlanan talep", requests: "Oluşturulan talep", offers: "Teklif", accepted: "Kabul edilen teklif",
  acceptanceRate: "Kabul oranı", offerCoverage: "Teklif alan talepler", noOffer: "24 saattir teklif almayan talep", activeSellers: "Aktif satıcı",
  openCases: "Açık vaka", failedBilling: "Başarısız ödeme", billingDrift: "Ödeme/üyelik ayrışması",
  billingDriftScanned: "Ayrışma taraması (hesap)", billingDriftTruncated: "Ayrışma taraması sınırı",
  zeroReach: "Hiç tedarikçiye ulaşmayan talep",
};

const alertKeys = new Set(["failedBilling", "noOffer", "companyClosures", "billingDrift", "billingDriftTruncated", "zeroReach"]);

export function healthMetricDisplay(key: string, value: number) {
  if (!Number.isFinite(value) || value < 0) return "Ölçülemedi";
  if (key === "billingDriftTruncated") return value ? "Sınıra ulaşıldı" : "Tamamlandı";
  return `${key.includes("Rate") || key.includes("Coverage") ? "%" : ""}${value.toLocaleString("tr-TR")}`;
}

export function healthMetricSummary(metrics: Record<string, number>) {
  const entries = Object.entries(metrics);
  return {
    alerts: entries.filter(([key, value]) => alertKeys.has(key) && value > 0),
    unknown: entries.filter(([, value]) => !Number.isFinite(value) || value < 0),
  };
}

export type HealthMetrics = Record<string, number>;

// A rate has no value until there is at least one record in its cohort.
export function displayHealthValue(metrics: HealthMetrics, key: string) {
  if ((key === "offerCoverage" && !(metrics.published > 0)) ||
      (key === "acceptanceRate" && !(metrics.offers > 0))) return "—";
  return healthMetricDisplay(key, metrics[key]);
}

export function offerDuration(minutes: number | null) {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return "—";
  if (minutes < 1) return "1 dk altı";
  const total = Math.round(minutes);
  if (total < 60) return `${total} dk`;
  const hours = Math.floor(total / 60);
  if (hours < 24) return `${hours} sa` + (total % 60 ? ` ${total % 60} dk` : "");
  return `${Math.floor(hours / 24)} gün` + (hours % 24 ? ` ${hours % 24} sa` : "");
}
