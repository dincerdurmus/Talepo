import type { AdvisorInput } from "./advisor";
import { fold } from "./refine-guide";
import { formatBudgetAnswer } from "@/lib/request-composer/v2/answer-apply-plan";

// Use only an unambiguous TRY amount. A range, another currency or an open
// budget must never turn into a single price in the question.
function budgetPhrase(value = "") {
  const raw = value.trim().replace(/try$/iu, "TL").replace(/[\u00a0\u202f]/g, " ");
  if (!/^(?:₺\s*)?(?:\d{1,12}|\d{1,3}(?:[. ]\d{3}){1,3})(?:,\d{1,2})?\s*(?:tl|₺)?$/iu.test(raw)
      || !/[1-9]/.test(raw)) return "Bütçenize";
  return formatBudgetAnswer(raw) + "’ye";
}

/** A local invitation, not a paid report. Never quote an estimate, infer
 * savings or use other people's data before the buyer explicitly opts in. */
export function advisorInvitation(input?: AdvisorInput | null) {
  const budget = budgetPhrase(input?.budget);
  const text = fold([input?.text, input?.product].join(" "));
  const rental = input?.category === "real-estate" && /\b(?:kiralik|kirala\w*|kiraya)\b/.test(text)
    && /\b(?:daire\w*|ev|konut\w*|apartman\w*|rezidans\w*)\b/.test(text);
  const [question, note] = invitationText(input?.category, text, budget, rental);
  const comparison = rental
    ? "Yeterli veri varsa benzer evlerde ilk teklifi ve anlaşılan kirayı göstereyim."
    : "Yeterli veri varsa benzer taleplerde ilk teklifi ve son fiyatı karşılaştırayım.";
  return { question, note, comparison };
}

function invitationText(category: string | undefined, text: string, budget: string, rental: boolean): [string, string] {
  switch (category) {
    case "real-estate":
      if (rental && !/\baidat\w*/.test(text)) return [budget + " aidat da dâhil mi?", "Ek giderleri soran bir not hazırlayayım."];
      return ["İlk masrafları kim karşılayacak?", "Tek seferlik ve düzenli giderleri ayrı ayrı soran bir not yazayım."];
    case "printing":
      if (/\bcanta\w*/.test(text) && /\b(?:karton|kraft|kagit)\b/.test(text))
        return ["Aynı ölçüyle maliyet düşebilir mi?", "Kalıp ve yerleşim seçeneklerini matbaaya soran bir not hazırlayayım."];
      return [budget + " baskı hazırlığı da dâhil mi?", "Prova, kesim ve teslimat bedellerini soran bir not yazayım."];
    case "services":
      if (/\b(?:(?:web|internet)\s*site\w*|web tasarim\w*)/.test(text))
        return [budget + " site bakımı da dâhil mi?", "Kurulum ve yenileme ücretlerini ayrı ayrı soran bir not yazayım."];
      return ["Hangi işler ek ücrete girer?", "Teslim kapsamını ve ek ücretleri netleştiren bir not hazırlayayım."];
    case "automotive":
      if (/\b(?:yedek parca|balata|amortisor|silecek|buji|tampon|far|aku|jant|filtre|lastik)(?:i|si|leri|lari)?\b/.test(text)
          && (!/\b(?:araba|otomobil|arac|suv|sedan|hatchback)\b/.test(text) || /\b(?:icin|yedek parca)\b/.test(text)))
        return ["Parçanın uyumu nasıl doğrulanacak?", "Parça kodunu ve ek masrafları soran bir not hazırlayayım."];
      if (/\b(?:bakim|tamir|onarim|servis)\b/.test(text))
        return [budget + " işçilik de dâhil mi?", "Parça ve işçilik ücretlerini ayrı ayrı soran bir not hazırlayayım."];
      return [budget + " teslim masrafları da dâhil mi?", "Bakım ve teslim giderlerini soran bir not hazırlayayım."];
    case "appliances":
      return [budget + " kurulum da dâhil mi?", "Taşıma ve bağlantı ücretlerini soran bir not hazırlayayım."];
    case "technology":
      return ["Hangi aksesuarlar ayrıca satılıyor?", "Gerekli aksesuarları ve garanti kapsamını soran bir not hazırlayayım."];
    case "machinery":
      return [budget + " devreye alma da dâhil mi?", "Kurulum ve bakım giderlerini soran bir not hazırlayayım."];
    case "furniture":
      return [budget + " montaj da dâhil mi?", "Kata taşıma ve montaj ücretlerini soran bir not hazırlayayım."];
    case "home-kitchen":
      return ["Paketin dışında hangi parçalar var?", "Gerekli ek parçaların bedelini soran bir not hazırlayayım."];
    case "health":
      return ["Sarf malzemeleri fiyata dâhil mi?", "Ürün belgelerini ve ek giderleri soran bir not hazırlayayım."];
    case "baby":
      return ["Gerekli parçalar pakete dâhil mi?", "Paket içeriğini ve ek parçaları soran bir not hazırlayayım."];
    default:
      return ["Talebinizi birlikte netleştirelim mi?", "Fiyatı etkileyen ayrıntıları soran bir not hazırlayayım."];
  }
}
