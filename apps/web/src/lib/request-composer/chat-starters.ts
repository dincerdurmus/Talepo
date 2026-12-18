/** A shortcut states only what the buyer picked. Keep examples out of the request. */
export const starters = [
  { id: "real-estate", label: "Kiralık daire", text: "Kiralık daire arıyorum.", preference: "g-roomCount" },
  { id: "technology", label: "Telefon", text: "Telefon arıyorum.", preference: "g-brand" },
  { id: "printing", label: "Cepli dosya", text: "Cepli dosya bastırmak istiyorum.", preference: undefined },
] as const;
