import type { DeclineReason } from "./decline-reasons";
import { isAllDistrictsSelection, splitDistrictSelection } from "@/lib/geo/turkey-districts";

export const RECOVERY_STEPS = [
  { hours: 1, label: "Eşleşmeleri kontrol et" },
  { hours: 6, label: "Alternatif firma ara" },
  { hours: 12, label: "Talep ayrıntılarını gözden geçir" },
  { hours: 24, label: "Yönetici incelemesine öncelik ver" },
  { hours: 48, label: "Alıcıya bölge esnekliğini sor" },
] as const;

export function recoveryStage(publishedAt: Date | null, now: Date): number {
  if (!publishedAt) return 0;
  const hours = (now.getTime() - publishedAt.getTime()) / 3_600_000;
  return RECOVERY_STEPS.reduce<number>((stage, step) => hours >= step.hours ? step.hours : stage, 0);
}

type Area = { city: string | null; district: string | null };
const fold = (s: string) => s.trim().toLocaleLowerCase("tr-TR");

/** Recovery must never relax the buyer's city or district selection. */
export function withinBuyerArea(request: Area, company: Area) {
  const [province, selected] = (request.city ?? "").split("/");
  const [office, district] = (company.city ?? "").split("/");
  if (fold(province) && fold(province) !== fold(office)) return false;
  const supplierDistrict = fold(company.district?.trim() || district || "");
  if (company.district?.trim() && district?.trim() && fold(district) !== supplierDistrict) return false;
  return [selected, request.district].every(value => {
    const choices = splitDistrictSelection(value);
    if (!choices.length || isAllDistrictsSelection(value)) return true;
    return !!fold(province) && choices.map(fold).includes(supplierDistrict);
  });
}

const tips: Record<DeclineReason, string> = {
  MIN_QUANTITY: "İstenen miktarı birimiyle yazın. Toplu alıma açıksanız alt ve üst sınırı belirtin.",
  DEADLINE: "Teslim tarihini kontrol edin. Esnekseniz kabul edebileceğiniz tarih aralığını yazın.",
  MISSING_INFO: "Ölçü, malzeme ve ürün özelliklerini ekleyin. Varsa bir örnek fotoğraf paylaşın.",
  OUT_OF_SCOPE: "Seçtiğiniz kategoriyle aradığınız ürün veya hizmetin uyumunu kontrol edin.",
  CAPACITY: "Kısmi teslim veya aşamalı hizmet sizin için uygunsa bunu belirtin.",
  LOCATION: "Teslim bölgesini kontrol edin. Uygunsa kargo veya farklı bir teslim noktası belirtin.",
  BUDGET: "Bütçenizin birim fiyatı mı toplam tutarı mı gösterdiğini ve neleri kapsadığını belirtin.",
};

/** Show only common suggestions, without names, individual responses or response counts. */
export function buyerRecoveryTips(counts: Partial<Record<DeclineReason, number>>) {
  return (Object.keys(tips) as DeclineReason[])
    .filter(key => (counts[key] ?? 0) >= 2)
    .sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0))
    .slice(0, 3)
    .map(key => tips[key]);
}
