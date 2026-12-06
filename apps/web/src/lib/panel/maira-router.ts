/**
 * MAIRA YÖNLENDİRİCİSİ (kurucu, 2026-12-06: "Maira'yı yönlendirici yapalım").
 *
 * Paneldeki "Maira'ya sor" kutusu önce yazılan her cümleyi yeni talep sayıp
 * talep sayfasına götürüyordu. Kurucu "Maira'ya ne sorulacak, yönlendirmesi
 * nasıl oluyor" diye sordu: "Gelen tekliflerim nerede?" yazan kişi de talep
 * açmış oluyordu.
 *
 * Bu modül cümleyi üç sonuçtan birine çevirir:
 *   navigate  panelde bir sayfa soruluyor ("tekliflerim nerede", "planım")
 *   request   bir şey aranıyor ("oyuncu masası arıyorum", "iphone 15")
 *   choose    emin değil ya da ilgisiz: kısa bir cevapla seçenek sunar;
 *             yalnız bir ad yazıldıysa talebi bir dokunuşla onaylatır,
 *             ilgisiz soruya ("hava durumu nasıl?") cevap uydurmaz
 * Kural tabanlıdır, ağ çağrısı yapmaz ve React bilmez. Kilitli Pro araç
 * sorulursa plan sayfasına götürür ve nedenini söyler.
 */
import { foldLabel } from "@/lib/knowledge/slug";

export type MairaRouteOption = { label: string; href: string };

export type MairaRoute =
  | { kind: "empty" }
  | { kind: "navigate"; href: string; say: string }
  | { kind: "request"; href: string; say: string }
  | {
      kind: "choose";
      say: string;
      options: MairaRouteOption[];
      /**
       * Kurallar emin değil: sayfa cümleyi yapay zekâya sorar (kurucu,
       * 2026-12-06), cevap gelmezse bu seçenekleri gösterir.
       */
      askAi?: boolean;
    };

/**
 * Yapay zekâ adımının seçebileceği hedefler (server/ai/maira-route-core.ts).
 * Anahtar ile sayfa burada, istemci ve sunucu için tek yerde durur.
 */
export const MAIRA_TARGET_HREFS: Record<string, string> = {
  "yeni-talep": "/talep",
  "gelen-teklifler": "/panel/gelen-teklifler",
  "verdigim-teklifler": "/panel/teklifler",
  taleplerim: "/panel/taleplerim",
  mesajlar: "/panel/mesajlar",
  bildirimler: "/panel/bildirimler",
  plan: "/panel/plan",
  profil: "/panel/profil",
  "talepleri-kesfet": "/panel/talepler",
  analiz: "/panel/analiz",
  sayfam: "/panel",
  takiplerim: "/panel/takiplerim",
  envanter: "/panel/envanter",
  ekip: "/panel/ekip",
  "firma-profili": "/panel/firma",
};

/** Kişinin menüsünde bulunan hedeflerin anahtarları. */
export function allowedMairaTargets(ctx: MairaRouteContext): string[] {
  return Object.entries(MAIRA_TARGET_HREFS)
    .filter(([, href]) => href === "/talep" || ctx.hrefs.has(href))
    .map(([key]) => key);
}

/** Bir sayfaya giderken Maira'nın söylediği sabit cümle. */
export function mairaSayForHref(href: string): string {
  return RULES.find((rule) => rule.href === href)?.say ?? "Bu sayfayı açıyorum.";
}

/** İlgisiz soruya sabit cevap: cevap uydurulmaz, talep açılmaz. */
export function mairaOfftopic(ctx: MairaRouteContext): MairaRoute {
  return {
    kind: "choose",
    say: "Bunu bilemiyorum. Ben Talepo'da talep açmana ve panelde yolunu bulmana yardım ederim. Şunlardan biri mi?",
    options: helpOptions(ctx),
  };
}

/** Yapay zekâ talep dediğinde. */
export function mairaRequest(text: string): MairaRoute {
  return {
    kind: "request",
    href: `/talep?query=${encodeURIComponent(text.trim())}`,
    say: "Talebini hazırlıyorum, birkaç kısa soru soracağım.",
  };
}

export type MairaRouteContext = {
  /** Menüde gerçekten bulunan sayfalar (plan ve hesaba göre süzülmüş). */
  hrefs: ReadonlySet<string>;
  /** Pro araçların açık olup olmadığı. */
  pro: { firsatlar: boolean; takip: boolean };
  /**
   * Firma hesabı (kurucu, 2026-12-06: "firma tarafını hiç test etmedik").
   * Firma menüsünde Taleplerim ve Gelen teklifler yoktur; bu sayfaları anan
   * cümle talep açmaz, kişisel hesaba geçmesi söylenir.
   */
  company?: boolean;
};

type Rule = {
  test: RegExp;
  href: string;
  label: string;
  say: string;
  /** Pro araç: kilitliyse plana gider. */
  pro?: "firsatlar" | "takip";
  /**
   * Güçlü söz panelin kendi nesnesini anar ("talebimi", "şifremi"): cümlede
   * "istiyorum" geçse de sayfaya gider. Zayıf söz ("plan", "ayar") bir şey
   * aranan cümlede talebe bırakılır ("ev için plan çizdirmek istiyorum").
   */
  strong?: boolean;
  /** Yalnız firma hesabında geçerli (firma menüsündeki sayfa). */
  company?: boolean;
};

/*
 * Sıra önemlidir: "talep oluştur" "talebim"den, "verdiğim teklif" "teklif
 * ver"den önce gelir. Desenler katlanmış metinde (küçük harf, Türkçe
 * işaretsiz) aranır.
 */
const RULES: Rule[] = [
  { strong: true, test: /\b(yeni (bir )?talep|talep (olustur|ac|yaz|gir)|ilan ver)/u, href: "/talep", label: "Yeni talep", say: "Yeni talep sayfasını açıyorum." },
  { strong: true, test: /\b(verdigim teklif|gonderdigim teklif|teklif verdigim|teklifim kabul|teklifim reddedil)/u, href: "/panel/teklifler", label: "Verdiğim teklifler", say: "Verdiğin teklifleri açıyorum." },
  { strong: true, test: /\b(gelen teklif|teklif gel(di|mis|ecek)|bana gelen|tekliflere .{0,20}bak|teklifleri (gor|incele|karsilastir)|(kim|hangi firma|kimse) teklif ver(di|medi|mis)|teklif\w* gel\w*|en (ucuz|uygun|iyi) teklif)/u, href: "/panel/gelen-teklifler", label: "Gelen teklifler", say: "Taleplerine gelen teklifleri açıyorum." },
  { strong: true, test: /\b(talebim|taleplerim|talebimi|taleplerimi|talebime|acik talep|actigim tale\w*|yazdigim tale\w*|ilanim|ilanimi|ilanlarim|sure\w* uzat)/u, href: "/panel/taleplerim", label: "Taleplerim", say: "Taleplerini açıyorum. Değiştirmek istediğin talebi buradan seçebilirsin." },
  { strong: true, test: /\b(iletisime gec\w*|mesaj\w*|yazisma\w*|gelen kutu\w*|(firma|satici|alici)\w*.{0,14}(konus|yaz)\w*)/u, href: "/panel/mesajlar", label: "Mesajlar", say: "Mesajlarını açıyorum." },
  { strong: true, test: /\bbildirim/u, href: "/panel/bildirimler", label: "Bildirimler", say: "Bildirimlerini açıyorum." },
  { strong: true, company: true, test: /\b(firsat|opportunity)/u, href: "/panel/firsatlar?view=ops", label: "Fırsat Merkezi", say: "Fırsat Merkezi'ni açıyorum." },
  { strong: true, company: true, test: /\b(takip ettigim|takiplerim|izledigim talep|kaydettigim talep)/u, href: "/panel/takiplerim", label: "Takiplerim", say: "Takip ettiğin talepleri açıyorum." },
  { strong: true, company: true, test: /\b(firma(mizin|min|mizi|mi)? (profil|bilgi|ayar)\w*|logo(mu|muzu)\b|logo(yu|muzu|mu)? (degistir|yukle|ekle|koy)\w*|kapak (gorsel|foto)\w*)/u, href: "/panel/firma", label: "Firma profili", say: "Firma profilini açıyorum. Logo ve kapak görselini buradan değiştirebilirsin." },
  { strong: true, test: /\b(ekibim\w*|ekibimiz\w*|ekibe (kisi|uye|calisan|birini|arkadas)\w*|ekip (uye|arkadas)\w* (ekle|davet|cikar|sil)\w*|(calisan|personel|kullanici)\w* (ekle|davet|cikar)\w*)/u, href: "/panel/ekip", label: "Ekip", say: "Ekip sayfasını açıyorum." },
  { strong: true, test: /\b(envanterim\w*|envanterimiz\w*|gizli envanter|envantere\w*|stoklarim\w*|stogum\w*)/u, href: "/panel/envanter", label: "Gizli envanter", say: "Gizli envanteri açıyorum." },
  { test: /\benvanter/u, href: "/panel/envanter", label: "Gizli envanter", say: "Gizli envanteri açıyorum." },
  { strong: true, test: /\bfirsat/u, href: "/panel/firsatlar", label: "Fırsatlar", say: "Fırsatları açıyorum.", pro: "firsatlar" },
  { strong: true, test: /\b(takip ettigim|takiplerim|izledigim talep|kaydettigim talep)/u, href: "/panel/firsatlar?view=tracking", label: "Takip", say: "Takip ettiğin talepleri açıyorum.", pro: "takip" },
  { strong: true, test: /\b(pro ne|planim|planimi|uyel\w*|abonel\w*|yukselt|profesyonel ol|pro ol|pro uyel|teklif hakk|ucretli plan)/u, href: "/panel/plan", label: "Plan", say: "Plan ve üyelik sayfasını açıyorum." },
  { test: /\b(plan|odeme)/u, href: "/panel/plan", label: "Plan", say: "Plan ve üyelik sayfasını açıyorum." },
  { strong: true, test: /\b(profil|hesabim|hesabimi|sifre\w*|numaram\w*|adresim\w*|e ?postam\w*|adimi|soyadimi)/u, href: "/panel/profil", label: "Profil", say: "Profil ve hesap ayarlarını açıyorum." },
  { test: /\b(e ?posta|mail adres|telefon numara|ayar)/u, href: "/panel/profil", label: "Profil", say: "Profil ve hesap ayarlarını açıyorum." },
  { strong: true, test: /\b(talepleri (kesfet|gor|ara)|teklif (vermek|verebil|vereyim|verecek)|musteri bul|satis yap\w*|hangi talepler|alanimda talep|(firmam|firmamiz|isletmem)\w* (icin )?(is|musteri|talep)|(is|musteri) ar\w* (firma|isletme)\w*)/u, href: "/panel/talepler", label: "Talepleri keşfet", say: "Teklif verebileceğin talepleri açıyorum." },
  { test: /\b(analiz|istatistik)/u, href: "/panel/analiz", label: "Analiz", say: "Analiz sayfasını açıyorum." },
  { strong: true, test: /\b(sayfam|panelim)/u, href: "/panel", label: "Sayfam", say: "Sayfanı açıyorum." },
  { strong: true, test: /\b(ana sayfa)/u, href: "/", label: "Ana sayfa", say: "Ana sayfayı açıyorum." },
];

/** Yalnız kişisel hesapta bulunan sayfalar: firmada sorulursa kişisel hesaba yönlendirilir. */
const PERSONAL_ONLY_HREFS: ReadonlySet<string> = new Set(["/panel/taleplerim", "/panel/gelen-teklifler", "/panel/profil"]);

/** Şikâyet, iade, destek: panelden çözülmez, talep de değildir. */
const SUPPORT = /\b(param\w* geri|sikayet\w*|iade\w*|dolandir\w*|musteri hizmet\w*|destek ekib\w*|canli destek|yetkiliyle)/u;

/** Bir şey aradığını söyleyen sözler. */
const REQUEST_SIGNAL =
  /\b(ariyorum|aramaktayim|lazim|istiyorum|ihtiyac\w*|almak|alacag\w*|satin al\w*|kiralik|kirala\w*|satilik|yaptir\w*|tamir\w*|montaj\w*|tadilat\w*|bakim\w*|servis\w*|tasarim\w*|baski\w*|adet|tane)\b|\d/u;

/** Soru biçimi: sayfa ya da yardım sorusu olabilir, talep sayılmaz. */
const QUESTION_SIGNAL =
  /\?|\b(nasil|nerede|nereden|neden|niye|ne zaman|kac|hangi|nedir|ne yap|yardim)\b|\b(mi|mu|mı|mü|misin|miyim|mudur)\b/u;

/** Selamlaşma ve sohbet: talep değildir, sayfa da değildir. */
const SMALL_TALK =
  /^(merhaba|selam|selamlar|gunaydin|iyi (gunler|aksamlar|geceler)|nasilsin|naber|tesekkur\w*|sag ?ol\w*|eyvallah|kimsin|sen kimsin|adin ne)\b/u;

/** Sitenin nasıl çalıştığı soruluyor. */
const HELP = /\b(nasil calis|ne ise yarar|talepo nedir|nasil kullan|ne yapabilirim|ne yapabiliyorsun|neler yapabilir)/u;

/** "Tekliflerim": alıcı mı satıcı mı belli değil (gelen/verdiğim yoksa). */
const BARE_OFFERS = /^(benim )?(tekliflerim|teklifler|teklif)( nerede| nerde)?\??$|\b(teklifim|tekliflerim|tekliflerimi|tekliflerime)\b/u;

function helpOptions(ctx: MairaRouteContext): MairaRouteOption[] {
  const options: MairaRouteOption[] = [
    { label: "Yeni talep", href: "/talep" },
    { label: "Taleplerim", href: "/panel/taleplerim" },
    { label: "Gelen teklifler", href: "/panel/gelen-teklifler" },
    /* Firma menüsünde ilk ikisi yok; onların yerine bunlar görünür. */
    { label: "Talepleri keşfet", href: "/panel/talepler" },
    { label: "Verdiğim teklifler", href: "/panel/teklifler" },
  ];
  return options.filter((option) => option.href === "/talep" || ctx.hrefs.has(option.href)).slice(0, 3);
}

function choiceOptions(text: string, ctx: MairaRouteContext): MairaRouteOption[] {
  const options: MairaRouteOption[] = [
    { label: "Evet, talep aç", href: `/talep?query=${encodeURIComponent(text)}` },
    { label: "Taleplerim", href: "/panel/taleplerim" },
    { label: "Gelen teklifler", href: "/panel/gelen-teklifler" },
    { label: "Talepleri keşfet", href: "/panel/talepler" },
    { label: "Mesajlar", href: "/panel/mesajlar" },
  ];
  return options.filter((option) => option.href.startsWith("/talep?") || ctx.hrefs.has(option.href)).slice(0, 4);
}

export function routeMairaInput(input: string, ctx: MairaRouteContext): MairaRoute {
  const text = input.replace(/\s+/gu, " ").trim();
  if (!text) return { kind: "empty" };
  const folded = foldLabel(text).replace(/[.,!;:]+/gu, " ").replace(/\s+/gu, " ").trim();

  if (SMALL_TALK.test(folded)) {
    return {
      kind: "choose",
      say: "Merhaba, ben Maira. Ne arıyorsan yaz, talebini birlikte hazırlayalım; ya da panelde nereye bakmak istediğini söyle.",
      options: helpOptions(ctx),
    };
  }

  if (SUPPORT.test(folded)) {
    return {
      kind: "choose",
      say: "Şikâyet ve destek konularında buradan yardım edemiyorum. Bir talep, teklif ya da mesajla ilgiliyse oradan bildirebilirsin.",
      options: [
        { label: "Taleplerim", href: "/panel/taleplerim" },
        { label: "Gelen teklifler", href: "/panel/gelen-teklifler" },
        { label: "Mesajlar", href: "/panel/mesajlar" },
      ].filter((option) => ctx.hrefs.has(option.href)),
    };
  }

  if (HELP.test(folded)) {
    return {
      kind: "choose",
      say: "Ne aradığını tek cümleyle yazarsın; ben birkaç kısa soruyla talebini tamamlarım, firmalar sana teklif verir. Nereden başlayalım?",
      options: helpOptions(ctx),
    };
  }

  if (BARE_OFFERS.test(folded) && !/\b(gelen|verdigim|gonderdigim)\b/u.test(folded)) {
    const options: MairaRouteOption[] = [];
    if (!ctx.company || ctx.hrefs.has("/panel/gelen-teklifler")) options.push({ label: "Gelen teklifler", href: "/panel/gelen-teklifler" });
    if (ctx.hrefs.has("/panel/teklifler")) options.push({ label: "Verdiğim teklifler", href: "/panel/teklifler" });
    if (options.length === 1) {
      const only = options[0]!;
      return {
        kind: "navigate",
        href: only.href,
        say: only.href === "/panel/teklifler" ? "Verdiğin teklifleri açıyorum." : "Taleplerine gelen teklifleri açıyorum.",
      };
    }
    return { kind: "choose", say: "Hangi teklifler? Taleplerine gelenler mi, senin verdiklerin mi?", options };
  }

  /* Harf yoksa ya da çok kısaysa ("123", "ok") talep açılmaz. */
  if (!/[a-z]{3,}/u.test(folded)) {
    return { kind: "choose", say: "Ne aradığını ya da nereye bakmak istediğini biraz açar mısın?", options: helpOptions(ctx) };
  }

  /* Bir şey aradığını açıkça söyleyen cümle sayfa adı geçse de taleptir ("plan çizdirmek istiyorum"). */
  const asksForSomething = REQUEST_SIGNAL.test(folded) && !QUESTION_SIGNAL.test(folded);

  {
    let missing: Rule | null = null;
    for (const rule of RULES) {
      if (asksForSomething && !rule.strong) continue;
      if (rule.company && !ctx.company) continue;
      if (!rule.test.test(folded)) continue;
      if (rule.pro && !ctx.pro[rule.pro]) {
        return {
          kind: "navigate",
          href: "/panel/plan",
          say: ctx.company
            ? `${rule.label} bu planda açılmıyor. Plan sayfasını açıyorum.`
            : `${rule.label} Profesyonel planda açılıyor. Plan sayfasını açıyorum.`,
        };
      }
      const known = Boolean(rule.pro) || rule.href === "/" || rule.href === "/talep" || ctx.hrefs.has(rule.href.split("?")[0]!) || ctx.hrefs.has(rule.href);
      if (!known) {
        if (rule.strong && !missing) missing = rule;
        continue;
      }
      return { kind: "navigate", href: rule.href, say: rule.say };
    }
    /*
     * Firma hesabında Taleplerim ve Gelen teklifler yoktur. "Talebimi
     * düzenlemek istiyorum" yazan firma kullanıcısına talep açılmaz.
     */
    if (missing && ctx.company && !PERSONAL_ONLY_HREFS.has(missing.href) && ctx.hrefs.has("/panel/plan")) {
      return { kind: "navigate", href: "/panel/plan", say: `${missing.label} bu planda açılmıyor. Plan sayfasını açıyorum.` };
    }
    if (missing && ctx.company && PERSONAL_ONLY_HREFS.has(missing.href)) {
      return {
        kind: "choose",
        say: `${missing.label} firma hesabında yok, kişisel hesabında duruyor. Hesap menüsünden kişisel hesabına geçebilirsin.`,
        options: helpOptions(ctx),
      };
    }
  }

  /*
   * Panelle ilgisiz soru ("hava durumu nasıl?", "dolar kaç?"): cevap uydurulmaz,
   * talep de açılmaz. Maira ne yapabildiğini söyler.
   */
  if (QUESTION_SIGNAL.test(folded) && !asksForSomething) {
    return { ...(mairaOfftopic(ctx) as Extract<MairaRoute, { kind: "choose" }>), askAi: true };
  }

  if (asksForSomething || REQUEST_SIGNAL.test(folded)) return mairaRequest(text);

  /*
   * Yalnız bir ad ("oyuncu masası", "hava durumu"): aranan şey olabilir de
   * olmayabilir de. Talep kendiliğinden açılmaz; bir dokunuşla onaylanır.
   */
  return {
    kind: "choose",
    say: `"${text}" için talep açayım mı?`,
    options: choiceOptions(text, ctx),
    askAi: true,
  };
}
