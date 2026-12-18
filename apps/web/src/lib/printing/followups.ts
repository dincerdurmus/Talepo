import { groups } from "./catalog";
import { operations, type Operation } from "./types";

export type DetailPrompt = { key: string; label: string; question: string; choices: string[] };

const offer = "Firma önersin";
const finishChoices = ["Mat selefon", "Parlak selefon", "Kaplama olmasın", offer];
const colored = ["Tek renk", "Renkli", "Baskısız", offer];
const size = /\b[a-b]\d\b|\d\s*(?:cm|mm)?\s*[x×*]\s*\d|cap\s*\d/;
const boxSize = /\d\s*(?:cm|mm)?\s*[x×*]\s*\d+(?:[,.]\d+)?\s*(?:cm|mm)?\s*[x×*]\s*\d/;
const board = /\d\s*(?:gr(?:am)?|g)(?:\b|lik)|\bkuse|bristol|\bkarton gramaji|\d\s*mm\s*(?:gri )?(?:mukavva|karton)/;
const coated = /selefon|selofan|kaplama (?:olmasin|yok|istem)|islemsiz|yuzey islemi yok|yuzey islemi istem/;
const printed = /baskisiz|baski yok|renkli|\b(?:tek|bir|iki|dort|\d+) renk|\b\d\s*\+\s*\d\b|cmyk|pantone/;
const faces = /(?:tek|cift|iki|her iki|on|arka|dis|ic) (?:yuz|yon|taraf)|\b\d\s*\+\s*\d\b|baskisiz/;
const file = /\bpdf\b|(?:dosya|tasarim|grafik|cizim)\w* (?:hazir|var|yok|gerekli)|hazir (?:dosya|tasarim|grafik|cizim)/;
const weight = /\d\s*(?:kg|kilo|gram|gr|g)\b(?!\s*\/|\s*(?:karton|kuse|kagit|kraft))/;
const attachedPocket = /(?:ayri|sonradan|disaridan|disardan|cep)\w*.{0,22}yapis(?:tir|mis)\w*|yapistirma(?:li)? cep/;
const hasWinding = (text: string) => /sarim/.test(text) && /gobek/.test(text) && /rulo cap|dis cap/.test(text);
const machineLabel = /(?:makine|makina)(?:de|yle|da|yla|ye| ile|si)|otomatik (?:hat|uygula|etiketleme)|etiketleme hatti|hatta uygula/;
const food = /(?:gida\w*|pizza\w*|yiyecek\w*|urun\w*) (?:ile )?(?:dogrudan |direkt )?temas|(?:dogrudan|direkt) (?:gida )?temas|gida\w* uygun/;
const onSite = /\bmontaj(?:li|i)?\b|yerinde uygulama|kurulum(?:lu)?\b/;
const finishArea = /\byaldiz\b|\bgofre\b|\bkabartma\b|(?:kismi|bolgesel) (?:uv )?lak/;

function fold(value: string) {
  return value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i").replace(/\s+/g, " ").trim();
}

// A mentioned technique is not necessarily required ("yaldız istemiyorum").
function required(text: string, term: RegExp) {
  return text.split(/[.;,!?\n]|\b(?:ama|ancak|fakat|yalnizca)\b/).some((part) => {
    const hit = term.exec(part);
    if (!hit || /(?:masin|mesin|madan|meden|mayacak|meyecek|masiz|mesiz)\b/.test(hit[0])) return false;
    if (/(?:veya|ya da)\s*$/.test(part.slice(0, hit.index)) ||
      /^\s*(?:veya|ya da)\b/.test(part.slice(hit.index + hit[0].length))) return false;
    return !/(?:istem\w*|olmasin|gerekm\w*|haric|gerek yok|degil|olmadan|yok|etmeyecek|etmiyor|opsiyonel|edilmeyecek|olmayacak|olmasa da olur)\b/.test(part.slice(hit.index + hit[0].length, hit.index + hit[0].length + 32));
  });
}

/**
 * Only enrich a product the buyer has confirmed. Never infer a category or
 * route a request here. Accumulate prior answers in display order, so a
 * prompt cannot make itself disappear and inactive branches stay inactive.
 */
export function printingDetails(productId: string, rawText: string, answers: Record<string, string>): DetailPrompt[] {
  const group = groups.find(g => g.products.some(p => p.id === productId));
  const product = group?.products.find(p => p.id === productId);
  if (!group || !product) return [];
  const result: DetailPrompt[] = [];
  let context = fold(rawText);
  const is = (...ids: string[]) => ids.includes(productId);
  const ask = (key: string, label: string, question: string, choices: string[] = [offer], known?: RegExp) => {
    if (known?.test(context)) return;
    result.push({ key, label, question, choices });
    const value = answers[key];
    if (key !== "variants" && value?.trim()) context += "\n" + fold(value);
  };
  const field = (index: number, key: string, choices?: string[], known?: RegExp) => {
    const [label, question] = group.questions[index];
    ask(key, label, question, choices, known);
  };
  const branch = (index: number, key: string, label: string, choices?: string[], known?: RegExp) =>
    ask(key, label, group.branches[index][1], choices, known);
  const specific = (choices?: string[], known?: RegExp, label = product.name) =>
    ask("detail", label, product.question, choices, known);
  const format = (index: number) => field(index, "size", [offer], size);
  const surface = () => field(4, "finish", finishChoices, coated);
  const foodContact = () => ask("contact", "Gıda teması", "Ürün ambalaja doğrudan değecek mi?",
    ["Doğrudan temas edecek", "Ürün ayrıca ambalajlı"], /dogrudan temas|ayrica ambalajli|temas etm|temas yok|gida temas/);

  switch (group.id) {
    case 1: {
      if (is("cepli-dosya")) {
        // Stock sheet size is not the finished folder or its insert size.
        if (!/\ba[345]\b|(?:kapali|bitmis|evrak|dosya)(?: ebat\w*| olcu\w*)?\s*\d|\d\s*(?:cm|mm)\s*(?:kapali|bitmis)/.test(context))
          ask("format", "Evrak", "Dosyanın içine A4 evrak mı koyacaksınız?", ["Evet, A4", "Farklı ölçü"]);
        if (/farkli olcu|^hayir$/m.test(context) && !size.test(fold(answers.format ?? "")))
          ask("insert", "Evrak ölçüsü", "İçine girecek evrakın eni ve boyu nedir?");
        if (!attachedPocket.test(context))
          ask("pocket", "Cep", product.question, ["Tek parça", "Ayrı yapıştırılsın", offer], /tek parca|kendinden cep|butunlesik cep/);
        field(3, "paper", ["350 g/m² kuşe", "300 g/m² kuşe", offer], board);
        surface();
      } else if (is("kase")) {
        specific(["Gövdeyle birlikte", "Yalnız lastik", offer]);
        ask("ink", "Mürekkep", "Kaşe hangi renk bassın?", ["Mavi", "Siyah", "Kırmızı"], /mavi|siyah|kirmizi/);
      } else {
        if (is("kartvizit")) {
          ask("detail", "İsim", "Tüm kartlarda aynı isim mi olacak?", ["Tek isim", "Birden fazla isim"], /(?:tek|ayni|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|\d+) (?:farkli )?isim|kisi basi/);
          if (/(?:birden fazla|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|[2-9]|\d{2,}) (?:farkli )?isim/.test(context))
            ask("variants", "İsimler", "Kartlar isimlere nasıl dağılsın?", ["Eşit dağılsın"], /kisi basi|her isim\w* \d+|esit/);
          field(0, "size", ["8,5 × 5,5 cm", "8,5 × 5 cm", offer], size);
        } else {
          specific();
          if (!is("klasor")) format(0);
        }
        field(1, "faces", ["Tek yüz", "Çift yüz", offer], faces);
        if (is("kartvizit", "davetiye", "menu", "katlamali-brosur", "tebrik-karti")) surface();
        else if (!is("klasor")) field(3, "paper", [offer], board);
      }
      if (required(context, finishArea)) branch(1, "area", "Özel işlem alanı");
      break;
    }
    case 2: {
      if (/\d+\s*(?:sayfa|sf\b)/.test(context)) {
        if (!/kapak (?:dahil|haric)|(?:ic|\+)\s*\d*\s*(?:sayfa )?kapak|\d+\s*\+\s*4|\d+ ic sayfa/.test(context))
          branch(0, "coverCount", "Kapak hesabı", ["Kapak dâhil", "Kapak ayrıca"]);
      } else field(1, "pages");
      format(0);
      if (!is("spiralli-egitim-foyu", "gazete-ve-bulten"))
        field(4, "binding", ["Tel dikiş", "Amerikan cilt", "Spiral", offer], /diki[s]|cilt|spiral/);
      if (!is("kitapcik")) specific(undefined, is("urun-katalogu") ? /renk provasi|prova iste/ : undefined);
      else field(2, "paper", [offer], board);
      break;
    }
    case 3:
      if (!is("karton-ambalaj-kilifi", "bardak-tasima-aparati", "karton-sise-tasiyici", "kendinden-kilitli-pasta-kutusu"))
        field(0, "size", ["Ürüne göre önerilsin"], boxSize);
      if (!is("askili-raf-kutusu", "karton-sise-tasiyici", "elle-kilitlenen-dipli-kutu", "bardak-tasima-aparati", "karton-ambalaj-kilifi"))
        field(1, "load", [offer], weight);
      if (is("otomatik-tabanli-kutu")) specific(["Düz sevk", "Kurulmuş teslim", offer], /duz sevk|kurulmus/);
      else specific();
      if (is("kartondan-yemek-kutusu", "kendinden-kilitli-pasta-kutusu")) foodContact();
      else field(4, "finish", ["Dışı renkli", "Dışı mat selefonlu", "Baskısız", offer], /baskisiz|selefon|dis yuz renkli/);
      if (required(context, food)) branch(0, "foodUse", "Temas yüzeyi");
      if (required(context, finishArea)) branch(2, "area", "Özel işlem alanı");
      break;
    case 4:
      if (!is("silindir-sivama-kutu", "sert-kitap-muhafazasi")) {
        if (!boxSize.test(context))
          ask("size", "Kutu ölçüsü", "Kutunun içten eni, boyu ve yüksekliği ne olsun?", ["Ürüne göre önerilsin"]);
        else field(0, "reference", ["İç ölçü", "Dış ölçü"], /ic(?:ten| olcu| ebat)|dis(?:tan| olcu| ebat)/);
      }
      if (is("ayri-kapakli-sivama-kutu")) {
        specific(["Tamamen", "Kısmen", offer], /(?:kapak|etek).{0,25}(?:\d\s*(?:cm|mm)|tamamen|kismen)|tam gecme/);
        if (/kismen/.test(context)) ask("lip", "Kapak eteği", "Kapak yanlardan kaç cm aşağı insin?", [offer], /kismen.{0,16}\d/);
      } else specific();
      field(2, "board", ["2 mm mukavva", "1,5 mm mukavva", offer], /\d\s*mm\s*(?:gri )?mukavva|mukavva\s*\d/);
      field(3, "finish", ["Dışı mat selefonlu", "İçi ve dışı baskılı", offer], /selefon|baskisiz|ic[i ].*dis[i ]|dis[i ].*ic[i ]/);
      break;
    case 5:
      if (is("pizza-kutusu")) {
        if (!boxSize.test(context) && !/\d\s*cm.*pizza|pizza.*\d\s*cm/.test(context))
          ask("size", "Pizza ölçüsü", "En büyük pizzanın çapı ve kutunun iç yüksekliği kaç cm?");
        ask("vents", "Buhar delikleri", "Buhar delikleri açılsın mı?", ["Açılsın", "Açılmasın", offer], /buhar delik/);
        foodContact();
      } else {
        field(1, "size", ["Ürüne göre önerilsin"], boxSize);
        if (!is("palet-tipi-buyuk-koli")) field(0, "load", [offer], weight);
        specific();
      }
      if (!is("sivamali-oluklu-urun-kutusu")) field(4, "ink", colored, printed);
      break;
    case 6:
      field(1, "size", [offer], boxSize);
      if (is("ip-sapli-karton-veya-kraft-canta")) {
        specific(["Pamuk ip", "Sentetik ip", offer], /pamuk|sentetik|polyester/);
        branch(0, "handle", "Sap uzunluğu", ["Elde", "Omuzda", offer], /elde tasi|omuz|sap\w* \d+\s*cm/);
      } else specific();
      if (is("sandvic-ve-durum-kesesi", "ekmek-torbasi")) foodContact();
      else field(2, "load", [offer], weight);
      field(4, "ink", ["İki yüzde aynı logo", "Yalnız ön yüz", "Baskısız", offer], faces);
      if (required(context, food)) branch(2, "foodUse", "Gıda türü");
      break;
    case 7:
      if (is("rulo-etiket")) {
        if (!machineLabel.test(context)) specific(["Elle", "Etiketleme hattında", offer], /\belle\b|\bmanuel\b|sarim yon/);
        if (required(context, machineLabel) && !hasWinding(context))
          ask("winding", "Sarım", "Sarım yönü, göbek çapı ve en büyük rulo çapı nedir?", ["Makineye göre netleştirelim"]);
      } else specific();
      format(1);
      if (!is("tekstil-bakim-etiketi", "karton-aski-etiketi", "isiyla-daralan-kilif-etiket")) {
        field(0, "substrate", ["Cam şişe", "Plastik kap", "Karton kutu", offer], /cam|sise|plastik|karton|metal yuzey|kraft kutu/);
        field(2, "exposure", ["Kuru raf", "Buzluk", "Islak ortam", "Açık hava"], /soguk|buzluk|kuru raf|nemli|islak|acik hava|suya dayanikli/);
        if (/soguk|buzluk/.test(context)) branch(1, "cold", "Uygulama sıcaklığı", ["Soğuk yüzeye", "Sonradan soğutulacak"], /soguk yuzey|sonradan sogu/);
      }
      break;
    case 8:
      specific();
      if (!is("baskili-ambalaj-bandi", "buzusen-paketleme-filmi", "otomatik-dolum-icin-bobin-film"))
        format(1);
      if (is("otomatik-dolum-icin-bobin-film")) branch(1, "winding", "Bobin bilgisi", [offer], /gobek.*sarim|sarim.*gobek/);
      if (!is("kargo-poseti", "baskili-ambalaj-bandi", "buzusen-paketleme-filmi", "koruklu-tasima-poseti")) {
        field(0, "contents", [offer], /\d\s*(?:g|kg|gr|ml|lt|litre|gram)\b/);
        if (!is("otomatik-dolum-icin-bobin-film", "kap-kapatma-filmi"))
          field(3, "closing", ["Elle dolum", "Otomatik hat", "Isıyla kapatma", offer], /elle dolum|dolum hatt|elle doldur|isiyla kapa|otomatik hat/);
      } else field(4, "ink", ["Tek tasarım", "Birden fazla tasarım", offer], printed);
      if (required(context, food)) branch(0, "storage", "Saklama koşulu");
      break;
    case 9:
      if (is("tarama-ve-dijital-arsiv")) {
        specific(["Evet, aranabilir olsun", "Görüntü yeterli"], /aranabilir|ocr/);
        branch(2, "digitalFormat", "Dijital dosya", ["PDF", "JPEG", "TIFF", offer], /pdf|jpe?g|tiff/);
        break;
      }
      if (is("mimari-proje-ciktisi")) {
        format(1);
        ask("scale", "Ölçek", "Paftalar hangi ölçekte basılacak?", ["Dosyadaki ölçekte", "1/50", "1/100"], /1\s*[:/]\s*\d|bire bir|olceginde/);
      } else {
        specific();
        format(1);
      }
      field(0, "source", ["PDF", "Fiziksel asıl", "Fotoğraf"], file);
      if (!is("fotograf-baskisi", "tek-adet-ambalaj-maketi"))
        field(2, "ink", ["Siyah beyaz", "Renkli", "Bazı sayfalar renkli"], /siyah beyaz|renkli/);
      break;
    case 10:
      if (!is("arac-giydirme")) field(1, "size", ["Yerinde ölçü alınsın"], size);
      specific(undefined, is("vinil-branda") ? /kusgozu|kusgozlu|gerdir|cerceveye ger/ : undefined);
      field(0, "scope", ["Sadece üretim", "Baskı ve montaj", "Yalnız uygulama"], /montaj|kurulum|yerinde uygulama|sadece (?:baski|uretim)/);
      if (required(context, onSite) || /(?:yalniz|sadece) uygulama/.test(context))
        branch(0, "height", "Uygulama yeri", ["Keşif yapılsın"], /\d\s*(?:m|metre)\s*yuksek|yukseklik.{0,10}\d/);
      if (!/(?:yalniz|sadece) (?:montaj|uygulama|kurulum)/.test(context))
        field(3, "artwork", ["Dosyam hazır", "Tasarım gerekli", "Sadece logom var"], file);
      break;
    case 11:
      if (!is("baskili-usb-bellek-veya-powerbank", "masa-takvimi", "duvar-takvimi"))
        field(0, "supply", ["Ürün bende", "Ürün ve baskı birlikte"], /elimde|urun\w* bende|ben verecegim|ben temin|firma temin|urun ve baski/);
      if (is("tisort-baskisi"))
        specific(["Siyah pamuk", "Beyaz pamuk", "Renkli polyester", offer], /siyah pamuk|beyaz pamuk|\bpolyester/);
      else specific();
      if (!is("masa-takvimi", "duvar-takvimi", "logolu-ajanda", "baskili-usb-bellek-veya-powerbank"))
        field(2, "placement", [offer], size);
      field(4, "personalization", ["Aynı görsel", "Her üründe farklı isim"], /ayni (?:logo|gorsel)|farkli isim|kisiye ozel|her birine/);
      if (/farkli isim/.test(context)) branch(1, "names", "İsim listesi");
      break;
    case 12:
      if (is("selefon-kaplama")) {
        ask("finish", "Kaplama", "Nasıl bir selefon istiyorsunuz?", ["Mat selefon", "Parlak selefon", "Kadife dokulu", offer], /(?:mat|parlak|kadife|soft touch) (?:selefon|selofan)|(?:selefon|selofan) (?:mat|parlak)/);
        ask("faces", "Kaplama yüzü", "Tek yüz mü, iki yüz mü kaplanacak?", ["Tek yüz", "Çift yüz"], faces);
      } else if (is("fason-tabaka-baski")) {
        ask("supply", "Kâğıt temini", "Kâğıdı kim sağlayacak?", ["Bende hazır", "Firma temin etsin"], /elimde|bende|ben verecegim|firma temin/);
        format(2);
        ask("ink", "Baskı", "Tabaka üzerine kaç renk baskı istiyorsunuz?", ["Tek renk", "Dört renk", offer], printed);
      } else if (is("kalipli-kesim")) {
        specific(["Bıçağım hazır", "Firma hazırlasın"], /bicag\w* hazir|hazir bicak|bicak var/);
        if (/bicag\w* hazir|hazir bicak|bicak var/.test(context)) branch(0, "dieSize", "Bıçak ölçüsü", [offer], /bicag.{0,18}\d+\s*[x×]/);
      } else specific();
      if (!is("hazir-etiket-uygulama", "bobin-dilimleme", "fason-ciltleme", "fason-tabaka-baski"))
        format(2);
      if (!is("hazir-etiket-uygulama")) field(1, "material", ["Kuşe kâğıt", "Karton", "Numuneye göre"], board);
      if (!is("selefon-kaplama", "hazir-etiket-uygulama", "fason-ciltleme", "bobin-dilimleme", "fason-tabaka-baski"))
        field(4, "output", ["Tabaka hâlinde", "Ayıklanmış", "Paketli", offer], /ayikla|paketli|tabaka halinde/);
      break;
    case 13:
      if (is("kutu-bicak-izi-cizimi")) {
        field(2, "size", [offer], boxSize);
        ask("closure", "Kapanış", "Kutu nasıl kapansın?", ["Geçmeli kapak", "Otomatik taban", offer], /gecmeli|otomatik taban/);
        branch(0, "board", "Karton kalınlığı", [offer], /\d\s*mm\s*karton|kalinli\w* \d/);
      } else {
        specific();
        if (!is("kesim-bicagi-imalati", "klise-hazirlama")) field(1, "source", ["PDF", "Logo", "Fotoğraf", "Henüz yok"], file);
      }
      if (!is("kesim-bicagi-imalati", "klise-hazirlama", "renk-provasi")) {
        field(4, "output", ["Baskıya hazır PDF", "Düzenlenebilir dosya", offer], /pdf olsun|pdf ist|duzenlenebilir|baskiya hazir pdf/);
        if (/duzenlenebilir/.test(context)) branch(2, "software", "Program");
      } else field(3, "spec", ["Şablon var", "Henüz yok", offer]);
      break;
    case 14:
      if (is("selefon-filmi")) {
        specific(["Termal selefon", "Ayrı tutkallı", offer], /termal|tutkal/);
        ask("film", "Film yüzeyi", "Film mat mı, parlak mı olsun?", ["Mat", "Parlak", offer], /\bmat\b|parlak/);
        if (!/\d+\s*mikron/.test(context)) ask("micron", "Kalınlık", "Film kaç mikron olsun?", [offer]);
      } else specific();
      if (is("selefon-filmi", "termal-transfer-seridi-ribon", "palet-strec-filmi") || /bobin|rulo/.test(context))
        branch(0, "reel", "Bobin özellikleri", [offer], /gobek.*metre|metre.*gobek/);
      else if (is("baski-kagidi", "kutu-kartonu", "kendinden-yapiskanli-ham-malzeme"))
        ask("size", "Tabaka ölçüsü", "Tabaka ölçüsü ne olmalı?", ["33 × 48,7 cm", "50 × 70 cm", offer], size);
      else field(3, "pack", [offer], /tam palet|paketli/);
      field(4, "substitution", ["Aynı ürün", "Muadil olabilir", "Numune sonrası karar"], /muadil|esdeger|ayni urun/);
      break;
  }
  return result;
}

/** Explicit mandatory work only. For example, buying film does not imply
 * applying it and providing a finished logo does not require design work. */
export function requestedOperations(productId: string, rawText: string, answers: Record<string, string>): Operation[] {
  const group = groups.find(g => g.products.some(p => p.id === productId));
  if (!group || group.id === 14) return [];
  if (group.id === 13) return ["ambalaj-grafik-tasarimi", "ticari-baski-tasarimi"].includes(productId) ? ["Tasarım"] : [];
  const text = [rawText, ...Object.values(answers)].map(fold).join("\n");
  const needed = new Set<Operation>();
  const add = (name: Operation, rule: RegExp, mandatory = false) => {
    if (mandatory || required(text, rule)) needed.add(name);
  };
  if (!/kaplama olmasin|selefonsuz|selofansiz|selefon (?:istem|olmasin|yok)|mat (?:veya|ya da) parlak/.test(text)) {
    add("Mat selefon", /\bmat (?:selefon|selofan)\w*|(?:selefon|selofan) mat\b/,
      productId === "selefon-kaplama" && fold(answers.finish ?? "") === "mat");
    add("Parlak selefon", /\bparlak (?:selefon|selofan)\w*|(?:selefon|selofan) parlak\b/,
      productId === "selefon-kaplama" && fold(answers.finish ?? "") === "parlak");
  }
  add("Yaldız", /\byaldiz(?:li|i)?\b|\bvarak(?:li)?\b/, productId === "varak-yaldiz");
  add("Gofre", /\bgofre(?:li)?\b|\bkabartma(?:li)?\b/, productId === "gofre");
  add("Kısmi lak", /(?:kismi|bolgesel) (?:uv )?lak\b/, productId === "kismi-lak");
  add("Özel kesim", /ozel kesim|sekilli kesim|bicakli kesim/, ["kalipli-kesim", "plotter-kesim", "cepli-dosya"].includes(productId));
  if (productId === "cepli-dosya")
    add("Cep yapıştırma", attachedPocket);
  add("Otomatik taban", /otomatik (?:taban|dip)/, productId === "otomatik-tabanli-kutu");
  if (group.id === 4) add("Kapak provası", /kapak (?:gecme )?prova\w*|gecme numune\w*/);
  add("Değişken baskı", /degisken (?:veri|baski)|farkli (?:isim|kod|numara)|her (?:etikette|urunde) (?:degis|farkli)/, ["kisiye-ozel-sertifika", "kisisellestirilmis-mektup"].includes(productId));
  if (productId === "rulo-etiket") add("Hatta uygun sarım", machineLabel);
  if (group.id === 10) add("Montaj", /\bmontaj(?:li|i|la)?\b|(?:yerinde|yalniz|sadece) uygulama|kurulum(?:lu)?\b/);
  add("Tasarım", /tasarim(?:i|ini)? (?:da )?(?:gerekli|istiyor|firma|hazirlansin|lazim|dahil)|tasarim dahil/);
  if ([1, 2, 9, 11, 12].includes(group.id))
    add("Ciltleme", /\bcilt(?:li|leme)?\b|(?:tel|iplik) dikis|spiral cilt/, productId === "fason-ciltleme");
  if ([3, 4, 5, 6, 8].includes(group.id)) add("Gıda temasına uygunluk", food);
  return operations.filter(op => needed.has(op));
}
