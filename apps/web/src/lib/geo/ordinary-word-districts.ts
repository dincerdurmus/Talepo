/**
 * CÜMLE SONU BİÇİMİNİN DIŞINDA KALAN İLÇE ADLARI (2026-12-05).
 *
 * `turkey-districts.ts` içindeki (f) biçimi cümlenin son sözcüğü olan yalın
 * ilçe adını yer sayar ("telefon kadıköy"). Bu dosya o biçimin İSTİSNA
 * listesidir ve yalnız oraya uygulanır: buradaki adlar ek, idari birim
 * sözcüğü, virgül bölümü ya da il adıyla okunmaya devam eder. Liste bir adı
 * yer YAPMAZ, yalnız zayıf bir biçimden geri çeker; bu yüzden eşleştiricinin
 * içine değil kendi dosyasına konuldu (eşleştirici ad sabiti taşımaz, bkz.
 * verify-geo-evidence-authority-v1).
 */
/**
 * (f) BİÇİMİNE GİREMEYEN İLÇE ADLARI. Bu ilçelerin adı aynı zamanda gündelik
 * bir Türkçe sözcük, tarih, bölge ya da ürün sözcüğüdür; cümlenin sonunda tek
 * başına durduklarında yer oldukları anlaşılmaz ("bardak çay", "kapı menteşe",
 * "teslim perşembe", "satılık konak"). ELLE SEÇİLMİŞTİR (curated, 2026-12-05):
 * yalnız tek bir ile ait ilçe adları arasından, sözcük olarak okunabilenler.
 * Birden çok ilde bulunan adlar (Kale, Pazar, Merkez) zaten tek bir yere
 * çözülmez ve burada yoktur. Bu adlar öbür biçimlerle okunmaya devam eder
 * ("Of'ta", "Çay'da", "afyon çay"). Büyük bir ilçenin adı gündelik sözcük
 * olsa da listeye alınmadı (Tuzla, Kartal, Avcılar, Bağcılar, Yenimahalle):
 * cümle sonunda yazıldıklarında neredeyse her zaman yerdirler.
 */
export const ORDINARY_WORD_DISTRICTS: ReadonlySet<string> = new Set([
  "19 mayıs", "aralık", "perşembe", "çarşamba",
  "adalar", "akdeniz", "marmara", "dicle", "kızılırmak", "çukurova", "körfez", "güney", "ulus", "güzelyurt",
  "araç", "of", "olur", "tut", "çat", "sur", "han", "hani", "bor", "bala", "ula", "çal", "çan", "çay",
  "orta", "genç", "eğil", "kulu", "kula", "köse", "köşk", "konak", "bahçe", "çiftlik", "çardak", "derbent",
  "maden", "termal", "hamur", "keskin", "susuz", "bulanık", "alaca", "delice", "dinar", "evren", "vize", "tire",
  "yumurtalık", "menteşe", "döşemealtı", "eldivan", "kangal", "kumru", "çubuk", "çınar", "kavak",
  "söğüt", "söğütlü", "kiraz", "üzümlü", "karpuzlu", "elmalı", "armutlu", "fındıklı", "kozlu", "kozluk",
  "kumlu", "kumluca", "kurşunlu", "yapraklı", "çayırlı", "yeşilli", "çeltik", "karasu", 
  "hayrat", "inhisar", "hassa", "bucak", "kaynarca", "derince", "ipekyolu", 
  "hocalar", "çobanlar", "hacılar", "bağlar", "pazarlar", "pazaryeri", "pazaryolu",
  "pazarcık", "çarşıbaşı", "demirci", "selim", "korkut", "çelebi", "defne", "belen", "bayındır", "kavaklıdere",
  /* Taramanın gösterdiği ek adlar: "2 kapaklı", "toz torbalı", "yuvarlak balya", "kar küre". */
  "kapaklı", "torbalı", "balya", "küre", "kozaklı", "sandıklı", "sivaslı", "ahırlı", "ağlı", "tavşanlı", "kargı",
  "kaş", "kulp", "dikili", "menemen", "çeşme", "menderes", "yıldırım", "ulaş", "kınık", "oltu",
  /* Marka adı. */
  "zara",
  /* Başka ilin tanınan semtiyle aynı ad: kişi çoğu zaman öbürünü kasteder (Maçka ve Kabataş İstanbul, Dikmen Ankara). */
  "maçka", "kabataş", "ömerli", "dikmen",
]);
