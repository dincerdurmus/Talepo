export const CANCELLATION_REASONS = [
  "Ürün veya hizmet sağlanamıyor.",
  "Teslim tarihinde anlaşamadık.",
  "Fiyat veya koşullarda anlaşamadık.",
  "Teslimatta sorun yaşandı.",
  "Diğer taraf yanıt vermiyor.",
  "İhtiyaç değişti.",
] as const;

export type CancellationAction = "REQUEST_CANCEL" | "APPROVE_CANCEL" | "OBJECT_CANCEL" | "WITHDRAW_CANCEL";
export type CancellationProposal = {
  id: string;
  side: "BUYER" | "PROVIDER";
  summary: string | null;
};
