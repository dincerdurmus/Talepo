import { containsBlockedContactInfo } from "@/lib/membership/contact-filter";
import { isLearnablePhrase, normalizeLearnedPhrase, normalizeLearnedText } from "@/lib/request-understanding/learned-routes";

/**
 * A suggestion may later become a public routing rule. Require the reviewer
 * to type a product name, never seed the field from the request or store an
 * example. Accept only a short phrase that occurs in the reviewed title.
 */
export function reviewLearningTerm(input: unknown, title: string, identities: (string | null | undefined)[]) {
  if (typeof input !== "string" || input.length > 48 || !/^[\p{L} ]+$/u.test(input) ||
      !isLearnablePhrase(input) || containsBlockedContactInfo(input)) return null;
  const phrase = normalizeLearnedPhrase(input);
  const words = phrase.split(" ");
  if (words.some(word => /^(?:arıyorum|istiyorum|alacağım|adet|tane|lazım|telefon|iletişim|adres|mail|satın|fiyat|teklif|teslim|bey|hanım)$/u.test(word))) return null;
  if (!(" " + normalizeLearnedText(title) + " ").includes(" " + phrase + " ")) return null;
  for (const identity of identities) {
    if (!identity) continue;
    const name = normalizeLearnedText(identity);
    if (name && ((" " + name + " ").includes(" " + phrase + " ") ||
                 (" " + phrase + " ").includes(" " + name + " "))) return null;
  }
  return phrase;
}
