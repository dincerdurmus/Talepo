/**
 * GÜNDELİK ÜRÜN ADLARI VE BEKLENEN KÖKLERİ (2026-12-05).
 *
 * Bu liste pazar verisi DEĞİLDİR, elle seçilmiştir: kişinin talep kutusuna
 * yalın yazacağı gündelik adlar ve her birinin gitmesi beklenen kök. Beklenen
 * kökler kurucu kararı değildir; kurucu bir satırı değiştirirse doğrulayıcı
 * ona uyar. Amaç tek tek cümle mühürlemek değil, "ürün tek başına yazılınca
 * kendi köküne gidiyor mu" sorusunu geniş bir listeyle ölçmektir.
 *
 * Netleştirme kararı olan adlar (koltuk, davlumbaz, cam...) burada yoktur;
 * onların kararı belirsizlik tablosundadır. Bilerek belirsiz bırakılan ambalaj
 * sözcükleri (etiket, karton çanta) ve iki kökte de gerçek olan "su pompası"
 * da yoktur. Taksonomide kendi yaprağı olan adın kökü taksonomiden alınmıştır
 * ("ütü masası" beyaz eşyada, "ateş ölçer" anne ve çocuktadır).
 */
export const EVERYDAY_PRODUCTS: Record<string, readonly string[]> = {
  technology: [
    "telefon", "cep telefonu", "akıllı telefon", "tablet", "laptop", "dizüstü bilgisayar", "masaüstü bilgisayar", "bilgisayar", "oyun bilgisayarı",
    "monitör", "televizyon", "kulaklık", "bluetooth kulaklık", "hoparlör", "soundbar", "akıllı saat", "akıllı bileklik", "fotoğraf makinesi", "kamera",
    "güvenlik kamerası", "aksiyon kamerası", "web kamerası", "webcam", "yazıcı", "tarayıcı", "klavye", "mouse", "oyun konsolu", "playstation", "powerbank",
    "şarj aleti", "şarj cihazı", "şarj kablosu", "telefon kılıfı", "ekran koruyucu", "projeksiyon cihazı", "projektör", "modem", "router", "harici disk",
    "hard disk", "ssd", "usb bellek", "flash bellek", "hafıza kartı", "ekran kartı", "işlemci", "anakart", "drone", "mikrofon", "tripod", "vr gözlük",
    "barkod okuyucu", "uydu alıcısı",
  ],
  appliances: [
    "buzdolabı", "çamaşır makinesi", "bulaşık makinesi", "kurutma makinesi", "fırın", "ankastre fırın", "ocak", "aspiratör", "klima", "derin dondurucu",
    "mikrodalga fırın", "mikrodalga", "elektrikli süpürge", "süpürge", "robot süpürge", "dikey süpürge", "ütü", "buharlı ütü", "saç kurutma makinesi",
    "saç düzleştirici", "tıraş makinesi", "epilatör", "kombi", "şofben", "termosifon", "kahve makinesi", "türk kahvesi makinesi", "çay makinesi",
    "tost makinesi", "blender", "air fryer", "airfryer", "fritöz", "su ısıtıcı", "kettle", "mutfak robotu", "mikser", "vantilatör", "elektrikli ısıtıcı",
    "elektrikli soba", "su sebili", "su arıtma cihazı", "hava temizleyici", "dikiş makinesi", "tartı", "ütü masası", "waffle makinesi", "ekmek kızartma makinesi",
    "meyve sıkacağı", "kıyma makinesi", "doğrayıcı",
  ],
  "home-kitchen": [
    "tencere seti", "tencere", "tava", "düdüklü tencere", "çaydanlık", "termos", "bardak seti", "tabak", "yemek takımı", "çatal bıçak seti", "fincan takımı",
    "saklama kabı", "bıçak seti", "kesme tahtası", "kilim", "vazo",
  ],
  /* KÖK DIŞI (kurucu kararı, bkz. qa/open-set/set-a-out-of-taxonomy.ts): ev ve mutfak kökü yalnız sofra
     ve mutfak takımını taşır. Ev tekstili, aydınlatma ve dekor 11 kökün hiçbirinde değildir; doğru
     davranış kategorisiz kalmaktır ve bir kökü emin biçimde iddia etmek hatadır. */
  NONE: [
    "nevresim takımı", "yorgan", "yastık", "battaniye", "havlu", "bornoz", "perde", "halı", "avize", "ampul", "abajur", "ayna", "saksı",
    "çöp kovası", "çamaşır sepeti",
  ],
  furniture: [
    "koltuk takımı", "kanepe", "çekyat", "yatak", "baza", "karyola", "gardırop", "komodin", "şifonyer", "yemek masası", "sandalye", "sehpa", "tv ünitesi",
    "kitaplık", "çalışma masası", "ofis koltuğu", "ofis masası", "bilgisayar masası", "ayakkabılık", "portmanto", "bahçe mobilyası", "berjer",
    "yatak odası takımı", "genç odası takımı",
  ],
  baby: [
    "bebek arabası", "puset", "mama sandalyesi", "biberon", "emzik", "bebek bezi", "bebek maması", "ana kucağı", "beşik", "park yatak", "yürüteç",
    "bebek telsizi", "göğüs pompası", "kanguru", "bebek küveti", "oyuncak", "ateş ölçer",
  ],
  automotive: [
    "araba", "otomobil", "ikinci el araba", "lastik", "kış lastiği", "jant", "akü", "silecek", "far", "balata", "amortisör", "buji", "yağ filtresi",
    "motor yağı", "oto paspas", "oto koltuk kılıfı", "araç kamerası", "oto teyp", "egzoz", "debriyaj seti", "motosiklet", "kar zinciri",
  ],
  machinery: [
    "matkap", "şarjlı matkap", "kompresör", "jeneratör", "kaynak makinesi", "forklift", "torna tezgahı", "hilti", "avuç taşlama", "testere", "dekupaj testere",
    "zımpara makinesi", "çim biçme makinesi", "motorlu testere", "dalgıç pompa", "hidrofor", "vinç", "transpalet", "ekskavatör", "traktör",
    "tornavida seti", "beton mikseri", "basınçlı yıkama makinesi",
  ],
  printing: [
    "kartvizit", "broşür", "el ilanı", "afiş", "katalog", "davetiye", "sticker", "kaşe", "tabela", "branda", "roll up", "magnet", "takvim",
    "ajanda", "zarf", "antetli kağıt",
  ],
  health: [
    "tansiyon aleti", "tekerlekli sandalye", "termometre", "şeker ölçüm cihazı", "nebulizatör", "işitme cihazı", "hasta yatağı", "koltuk değneği",
    "oksimetre", "hasta bezi",
  ],
  "real-estate": ["daire", "kiralık daire", "satılık ev", "arsa", "dükkan", "villa", "tarla"],
  services: ["boya badana", "nakliyat", "ev temizliği", "tadilat", "özel ders", "halı yıkama", "elektrikçi"],
};
