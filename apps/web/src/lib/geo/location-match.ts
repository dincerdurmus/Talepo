/**
 * TALEBİN KONUMU FİRMANIN KONUMUYLA EŞLEŞİYOR MU — dağıtımın şehir kanalı.
 *
 * Eski kural (aynı metin ya da biri öbürünü içeriyor) olduğu gibi durur; bu
 * dosya ona yalnız EKLER (kurucu, 2026-12-02: emlakta birden çok ilçe ve
 * "Tümü"). Talep "İstanbul / Kadıköy, Üsküdar" taşıdığında eski kural
 * Üsküdar'daki firmayı görmüyordu ("istanbul / üsküdar" o metnin içinde
 * geçmez); "İstanbul / Tümü" ise ilçesi yazılı hiçbir firmayla eşleşmiyordu.
 * İkisi de güven sözleşmesi 2'nin sessiz kaçırmasıdır.
 *
 * Ek kural: iller aynıysa ve talep il genelini ("Tümü") istiyorsa o ildeki
 * her firma eşleşir; talep birden çok ilçe sayıyorsa firmanın ilçesi o
 * listede olmalıdır. Kural hiçbir eski eşleşmeyi kaldırmaz.
 */
const fold = (value: string | null | undefined) => (value ?? "").trim().toLocaleLowerCase("tr-TR");

export function requestCityMatchesCompanyCity(
  requestCity: string | null | undefined,
  companyCity: string | null | undefined,
): boolean {
  const a = fold(requestCity);
  const b = fold(companyCity);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const [requestProvince, requestRest] = a.split("/").map((part) => part.trim());
  const [companyProvince, companyDistrict] = b.split("/").map((part) => part.trim());
  if (!requestRest || !requestProvince || requestProvince !== companyProvince) return false;
  const districts = requestRest.split(",").map((part) => part.trim()).filter(Boolean);
  if (districts.includes(fold("Tümü"))) return true;
  return Boolean(companyDistrict) && districts.includes(companyDistrict!);
}
