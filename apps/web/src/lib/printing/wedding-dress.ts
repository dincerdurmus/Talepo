import { isRentalRequest } from "@/lib/request-composer/application-fields";
import { foldTr } from "@/lib/request-understanding/tr-fold";
import type { Reply, Turn } from "./chat";

// These are buyer preferences, not a new catalogue category or inventory fields.
// Keep punctuation in dates and sizes while folding Turkish words for matching.
function wantsDress(text: string) {
  if (!/\bgelinli(?:k(?:ler\w*)?|g(?:i|im|imi|ini|ine))\b/.test(text)) return false;
  if (/\bgelinlik degil\b|\b(?:kuru temizle\w*|tadilat\w*|tamir\w*|fotograf\w*|magazasi|dukkani|dikis makinesi)\b/.test(text)) return false;
  // "Gelinlik ve duvak" includes a dress. "Gelinliğim için duvak" does not.
  return !/\bgelinli\w*\s+(?:icin\s+)?(?:bir\s+)?(?:duvak|ayakkabi|askisi|askilik|kilif|aksesuar|tac|buketi|kumas|kalib|dolab|cantasi|temizlig)\w*\b/.test(text);
}

function method(text: string) {
  // Don't pick a side in a comparison or turn a negative into a preference.
  const positive = text.replace(/\b(?:kiralik|kirala\w*|satin al\w*|ozel dikim|diktir\w*)\s+(?:degil|istemiyorum)\b/g, "");
  const rental = isRentalRequest({rawText:positive});
  const bespoke = /\b(?:ozel dikim|diktir\w*|olculerime gore dik\w*|gelinli\w* (?:dikimi|diken|yaptir\w*))\b/.test(positive);
  const purchase = /\b(?:satin al\w*|satilik|ikinci el|2\.?\s*el|alacagim|almak istiyorum)\b/.test(positive);
  if ([rental, bespoke, purchase].filter(Boolean).length !== 1) return;
  return rental ? "rent" : bespoke ? "custom" : "buy";
}

const date = /\b(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)(?:ta|te|da|de|a|e|in|un)?\b|\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|\b\d+\s*(?:gun|hafta|ay) (?:sonra|icinde)\b/;

export function weddingDressQuestions(raw: string, replies: Reply[], service: boolean): Turn[] | null {
  const text = foldTr(raw.toLocaleLowerCase("tr-TR").replace(/nişan/g, " ")).replace(/\s+/g, " ")
    // "Kiralık gelinlik değil, satın almak istiyorum" rejects the rental, not the dress.
    .replace(/\b(?:kiralik|satilik|ozel dikim) gelinlik degil[, ]+(?=satin al|kirala|kiralik|ozel dikim|diktir)/g, "gelinlik ");
  if (!wantsDress(text)) return null;
  const stated = method(text);
  if (service && stated !== "custom") return null;
  const answers = new Map(replies.map(r => [r.prompt.key, r.answer]));
  const questions: Turn[] = [];
  function ask(id: string, label: string, question: string, choices: string[], guided = true, placeholder?: string) {
    const key = "dress:" + id;
    if (!answers.has(key)) questions.push({
      kind: "general", key, label, question, optional: true, guided, placeholder,
      choices: [...choices, "Şimdilik geç"],
    });
  }

  const mode = stated ?? method(foldTr(answers.get("dress:method") ?? ""));
  if (!stated) ask("method", "Gelinlik tercihi", "Gelinlik için hangisini düşünüyorsunuz?",
    ["Satın almak", "Kiralamak", "Özel dikim"]);
  if (!/\b(?:a[ -]?kesim\w*|prenses|(?:yarim )?balik|duz kesim\w*|bohem|helen|kabarik|sade)\b/.test(text)) {
    ask("cut", "Gelinlik modeli", "Nasıl bir gelinlik hayal ediyorsunuz?",
      ["A kesim", "Prenses", "Balık", "Düz kesim", "Bohem", "Fark etmez"]);
  }
  if (mode === "buy" && !/\b(?:sifir|kullanilmamis|ikinci el|2\.?\s*el)\b/.test(text)) {
    ask("condition", "Ürün durumu", "Sıfır mı arıyorsunuz, ikinci el de olur mu?",
      ["Sadece sıfır", "İkinci el de olabilir", "Sadece ikinci el"]);
  }
  if (mode === "custom") {
    if (!/\bprova\w*\b/.test(text)) ask("fitting", "Prova", "Ölçü ve prova için size hangisi uygun?",
      ["Atölyeye gidebilirim", "Yerinde prova istiyorum", "Firma önerisini bekliyorum"]);
  } else if (!/\b(?:(?:\d{2}|x{0,3}[ls]|m)\s*beden\w*|beden\w*\s*:?\s*(?:\d{2}|x{0,3}[ls]|m))\b/.test(text)) {
    ask("size", "Beden", "Hangi beden gelinlik arıyorsunuz?", ["34", "36", "38", "40", "42", "44"],
      true, "Farklı bir beden veya aralık yazın");
  }
  if (!date.test(text)) {
    if (mode === "rent") ask("rentalDates", "Kiralama tarihleri", "Gelinliği hangi tarihler arasında kiralamak istersiniz?",
      [], true, "Örn. 12–15 Haziran 2027");
    else ask("readyBy", "Hazır olması gereken tarih", "Gelinliğiniz en geç ne zaman hazır olmalı?",
      [], true, "Bir tarih veya yaklaşık süre yazın");
  }
  // More preferences remain available in the details sheet without lengthening the chat.
  if (!/\b(?:beyaz|ekru|krem|sampanya|ivory)\b/.test(text)) {
    ask("color", "Renk", "Renk tercihiniz var mı?", ["Beyaz", "Kırık beyaz", "Ekru", "Şampanya"], false);
  }
  if (!/\b(?:dantel\w*|saten|tul|sifon|ipek)\b/.test(text)) {
    ask("fabric", "Kumaş", "Hangi kumaşı tercih edersiniz?", ["Saten", "Dantel", "Tül", "Şifon"], false);
  }
  if (!/\bduvak\w*\b/.test(text)) ask("veil", "Duvak", "Duvak teklife dahil olsun mu?",
    ["Dahil olsun", "Ayrı fiyat verilsin", "Duvak istemiyorum"], false);
  return questions;
}
