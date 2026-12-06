/**
 * FIRSAT PANOSU SÜTUNLARI (kurucu, 2026-12-06: onaylı firma tasarımı).
 * Sütun gerçek durumdan gelir: atanmamış, ekipte, teklif verildi, kabul
 * edildi. Taslak teklif kaydı tutulmadığı için "hazırlanıyor" sütunu yok.
 */
export type BoardColumnId = "unassigned" | "assigned" | "offered" | "accepted";

export const BOARD_COLUMNS: ReadonlyArray<{ id: BoardColumnId; title: string; dot: string }> = [
  { id: "unassigned", title: "Atanmamış", dot: "#2563eb" },
  { id: "assigned", title: "Ekipte", dot: "#ea580c" },
  { id: "offered", title: "Teklif verildi", dot: "#7c3aed" },
  { id: "accepted", title: "Kabul edildi", dot: "#0f766e" },
];

export function boardColumnOf(item: {
  assignedToMemberId: string | null;
  offerStatus: string | null;
}): BoardColumnId {
  if (item.offerStatus === "ACCEPTED") return "accepted";
  if (item.offerStatus) return "offered";
  return item.assignedToMemberId ? "assigned" : "unassigned";
}
