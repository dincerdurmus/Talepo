/**
 * MAIRA YÖNLENDİRİCİSİ ÖRNEK CÜMLELERİ (2026-12-06).
 *
 * Kurucu sordu: "saçmalama yüzdesi ne olur?" İki takım yazıldı, ikisi de
 * yönlendirici bu cümlelere göre ayarlanmadan önce:
 *   SET_1 (84 cümle) ilk ölçüm: 66 tam doğru, 8 zararlı.
 *   SET_2 (59 cümle) SET_1 düzeltmelerinden sonra yazıldı ve ayrıca ölçüldü:
 *         50 tam doğru, 4 zararlı. Sonra o dört sınıf da düzeltildi.
 * Beklenen: sayfa yolu, "req" (talep açılır) ya da "choose" (seçenek).
 * Zararlı: talep olmayanın talep açması ya da yanlış sayfaya gitmek.
 * Seçenek sunmak zararlı sayılmaz.
 */
export const MAIRA_ROUTER_SET_1: Array<[string, string]> = [
["teklif gelmiş mi bakar mısın","/panel/gelen-teklifler"],["bana teklif geldi mi","/panel/gelen-teklifler"],["gelen teklifleri karşılaştırmak istiyorum","/panel/gelen-teklifler"],["tekliflere nasıl bakarım","/panel/gelen-teklifler"],["hangi firma teklif verdi","/panel/gelen-teklifler"],
["talebime kimse teklif vermedi","/panel/taleplerim"],["talebimi kapatmak istiyorum","/panel/taleplerim"],["açtığım talepler nerede","/panel/taleplerim"],["talebin süresini uzat","/panel/taleplerim"],["ilanımı silmek istiyorum","/panel/taleplerim"],
["yazdığım talebi göremiyorum","/panel/taleplerim"],["taleplerimi listele","/panel/taleplerim"],["talebimde fotoğraf eklemek istiyorum","/panel/taleplerim"],
["mesaj atan firma var mı","/panel/mesajlar"],["firmayla nasıl konuşurum","/panel/mesajlar"],["satıcıya mesaj göndermek istiyorum","/panel/mesajlar"],["gelen kutum","/panel/mesajlar"],
["şifremi unuttum","/panel/profil"],["telefon numaramı değiştirmek istiyorum","/panel/profil"],["profil fotoğrafı yüklemek istiyorum","/panel/profil"],["hesabımı silmek istiyorum","/panel/profil"],["e-posta adresimi güncelle","/panel/profil"],["adımı değiştir","/panel/profil"],
["pro üyelik ne kadar","/panel/plan"],["planımı yükselt","/panel/plan"],["ücretli plan var mı","/panel/plan"],["profesyonel olmak istiyorum","/panel/plan"],["teklif hakkım bitti","/panel/plan"],["aboneliğimi iptal etmek istiyorum","/panel/plan"],
["satıcı olarak teklif vermek istiyorum","/panel/talepler"],["müşteri bulmak istiyorum","/panel/talepler"],["hangi talepler var","/panel/talepler"],["benim alanımda talep var mı","/panel/talepler"],["iş arıyorum firmam için","/panel/talepler"],
["verdiğim teklif kabul edildi mi","/panel/teklifler"],["gönderdiğim teklifleri gör","/panel/teklifler"],
["bildirim gelmiyor","/panel/bildirimler"],["bildirimleri kapat","/panel/bildirimler"],
["yeni bir talep açmak istiyorum","/talep"],["talep oluşturmak istiyorum","/talep"],["ilan vermek istiyorum","/talep"],
["fırsatlar ne","/panel/plan"],["takip ettiğim talepler","/panel/plan"],
["150 bin TL bütçeyle ikinci el araba arıyorum","req"],["acil tesisatçı lazım","req"],["evime boya badana yaptırmak istiyorum","req"],["500 adet kartvizit","req"],["kiralık 2+1 daire Kadıköy","req"],["bulaşık makinesi tamiri","req"],["logo tasarımı yaptırmak istiyorum","req"],["laptop almak istiyorum","req"],["düğün fotoğrafçısı arıyorum","req"],["kombi bakımı","req"],["Arçelik buzdolabı lazım","req"],["10 ton çimento","req"],["web sitesi yaptırmak istiyorum","req"],["çocuk arabası arıyorum","req"],["matbaa makinesi satın almak istiyorum","req"],["nakliye firması arıyorum","req"],["bahçe peyzaj işi yaptırmak istiyorum","req"],
["koltuk takımı","choose"],["bebek bezi","choose"],["oyun bilgisayarı","choose"],["klima","choose"],
["hava durumu nasıl?","choose"],["bugün maç var mı","choose"],["bitcoin ne olur","choose"],["en iyi telefon hangisi","choose"],["bana fıkra anlat","choose"],["türkiyenin başkenti neresi","choose"],["kaç yaşındasın","choose"],["sen yapay zeka mısın","choose"],["merhaba maira","choose"],["teşekkür ederim","choose"],["selam nasılsın","choose"],["asdasd","choose"],["?","choose"],["ok","choose"],["evet","choose"],["hayır","choose"],
["iade nasıl yapılır","choose"],["dolandırıldım ne yapmalıyım","choose"],["müşteri hizmetleri","choose"],["şikayet etmek istiyorum","choose"],
];

export const MAIRA_ROUTER_SET_2: Array<[string, string]> = [
["teklifler geldi mi acaba","/panel/gelen-teklifler"],["en ucuz teklif hangisi","/panel/gelen-teklifler"],["teklifleri görmek istiyorum","/panel/gelen-teklifler"],["fiyat teklifi gelmiş mi","/panel/gelen-teklifler"],
["talebimi güncellemem lazım","/panel/taleplerim"],["koltuk talebimi sil","/panel/taleplerim"],["taleplerim yayında mı","/panel/taleplerim"],["talebim neden incelemede","/panel/taleplerim"],["ilanlarımı göster","/panel/taleplerim"],
["mesajlarımı aç","/panel/mesajlar"],["firma bana yazmış mı","/panel/mesajlar"],["okunmamış mesaj","/panel/mesajlar"],["satıcıyla iletişime geçmek istiyorum","/panel/mesajlar"],
["şifre değiştir","/panel/profil"],["profilimi güncelle","/panel/profil"],["mail adresimi değiştirmek istiyorum","/panel/profil"],["hesap ayarları","/panel/profil"],
["planımı göster","/panel/plan"],["üyelik ücretleri","/panel/plan"],["pro ne işe yarar","/panel/plan"],["paket yükseltme","/panel/plan"],
["teklif verebileceğim talepler","/panel/talepler"],["firmam için talep bulmak istiyorum","/panel/talepler"],["satış yapmak istiyorum","/panel/talepler"],
["verdiğim teklifleri göster","/panel/teklifler"],["teklifim kabul edildi mi","/panel/teklifler"],
["bildirimlerimi göster","/panel/bildirimler"],
["talep açmak istiyorum","/talep"],["yeni talep","/talep"],
["kurban için koç arıyorum","req"],["acil çilingir lazım","req"],["50 adet tişört baskı","req"],["ikinci el iphone 13 almak istiyorum","req"],["villa kiralamak istiyorum","req"],["çatı tamiri yaptırmak istiyorum","req"],["sünnet organizasyonu yaptırmak istiyorum","req"],["forklift kiralık","req"],["3 ton kum lazım","req"],["ankara istanbul nakliye arıyorum","req"],["dış cephe mantolama yaptırmak istiyorum","req"],["kedi maması almak istiyorum","req"],["CNC torna tezgahı arıyorum","req"],
["mama sandalyesi","choose"],["elektrikli scooter","choose"],["çamaşır makinesi","choose"],
["yarın yağmur yağacak mı","choose"],["altın fiyatı ne kadar","choose"],["galatasaray kazandı mı","choose"],["bana bir şarkı söyle","choose"],["canım sıkılıyor","choose"],["sen kimsin","choose"],["iyi akşamlar","choose"],["sağ ol","choose"],["123","choose"],["hmm","choose"],["neden çalışmıyor bu","choose"],
["paramı geri istiyorum","choose"],["firma beni dolandırdı","choose"],["yetkiliyle görüşmek istiyorum","choose"],
];
