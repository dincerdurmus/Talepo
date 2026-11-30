/**
 * True when composer text matches the last understood rawInput and sync is idle.
 * Prevents showing Heidelberg facts while the user is mid-edit on Arçelik text.
 */
export function understandingMatchesComposerText(input: {
  composerText: string;
  understandingRawInput?: string | null;
  isSyncing: boolean;
}): boolean {
  if (input.isSyncing) return false;
  const composer = input.composerText.trim();
  if (!composer) return false;
  const understood = (input.understandingRawInput ?? "").trim();
  if (!understood) return false;
  /*
    BÜYÜK/KÜÇÜK HARF VE BOŞLUK BAYATLIK DEĞİLDİR (canlı sitede ölçüldü,
    2026-11-30). Emlak › Konut kutucuğu metni "konut arıyorum." yazıyor,
    anlama ise aynı cümleyi "Konut arıyorum." diye okuyordu. Katı eşitlik
    anlamayı bayat sayıyor, soru paneli hiç açılmıyor ve kişi "Maira
    düşünüyor" ekranında kalıyordu. Aynı cümlenin harf ve boşluk farkı aynı
    anlamadır; farklı sözcük hâlâ bayattır.
  */
  const norm = (v: string) => v.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
  return norm(composer) === norm(understood);
}
