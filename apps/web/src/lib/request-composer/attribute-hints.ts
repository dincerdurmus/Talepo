/**
 * Thin attribute helpers for hybrid state — not a second intent/category brain.
 * Fills screenSize / resolution / productType cues from raw text when present.
 */

import { findTechnologyProduct } from "@/lib/ai/parser/brand-catalog";
import { isConversationStopword } from "@/lib/ai/parser/negation";
import { hasFurnitureObjectNoun } from "@/lib/ai/parser/category";
import {
  looksLikeTelevisionScreenContext,
  typicalTelevisionSizeInText,
} from "@/lib/request-understanding/number-role";
import { resolveTaxonomyAlias, ensureTaxonomyLoaded } from "@/lib/taxonomy";

const PRODUCT_HINTS: Array<{
  keys: RegExp;
  productType: string;
  taxonomyQuery: string;
  categoryId?: string;
}> = [
  {
    keys: /\b(televizyon|televizyona|televizyonu|\btv\b)\b/i,
    productType: "televizyon",
    taxonomyQuery: "televizyon",
  },
  {
    keys: /\b(dizüstü|dizustu|laptop|notebook)\b/i,
    productType: "dizüstü bilgisayar",
    taxonomyQuery: "dizüstü bilgisayar",
  },
  {
    keys: /\boyun\s*(bilgisayarı|bilgisayari|pc)\b|\bgaming\s*(pc|laptop)\b/i,
    productType: "oyun bilgisayarı",
    taxonomyQuery: "oyun bilgisayarı",
  },
  {
    keys: /\b(masaüstü|masaustu)\s*(bilgisayar|pc)?\b|\bdesktop\b/i,
    productType: "masaüstü bilgisayar",
    taxonomyQuery: "masaüstü bilgisayar",
  },
  {
    keys: /\b(cep\s*telefonu|akıllı\s*telefon|akilli\s*telefon|smartphone|iphone)\b/i,
    productType: "cep telefonu",
    taxonomyQuery: "cep telefonu",
  },
  {
    keys: /\b(tablet|ipad)\b/i,
    productType: "tablet",
    taxonomyQuery: "tablet",
  },
  {
    // Avoid \\b — TR letters like ş break ASCII word boundaries
    keys: /şaraplık/i,
    productType: "şaraplık",
    taxonomyQuery: "şaraplık",
    categoryId: "furniture",
  },
  {
    keys: /koltuk\s*takımı|köşe\s*koltuk/i,
    productType: "koltuk takımı",
    taxonomyQuery: "koltuk takımı",
  },
  {
    keys: /\b(süpürge|supurge|vacuum)\b/i,
    // Display value — keep proper diacritics; the board used to show "Supurge".
    productType: "süpürge",
    taxonomyQuery: "Elektrikli Süpürge",
  },
  {
    keys: /buzdolabı|buzdolabi/i,
    productType: "Buzdolabı",
    taxonomyQuery: "Buzdolabı",
  },
  {
    keys: /çamaşır\s*makinesi|camasir\s*makinesi/i,
    productType: "Çamaşır Makinesi",
    taxonomyQuery: "Çamaşır Makinesi",
  },
  {
    keys: /bulaşık\s*makinesi|bulasik\s*makinesi/i,
    productType: "Bulaşık Makinesi",
    taxonomyQuery: "Bulaşık Makinesi",
  },
  {
    keys: /mikrodalga/i,
    productType: "Mikrodalga Fırın",
    taxonomyQuery: "Mikrodalga Fırın",
  },
  {
    keys: /şarap\s*dolabı|sarap\s*dolabi/i,
    productType: "Şarap Dolabı",
    taxonomyQuery: "Şarap Dolabı",
  },
  {
    keys: /\bklima\b/i,
    productType: "Klima",
    taxonomyQuery: "Klima",
  },
  {
    keys: /airfryer|fritöz|fritoz/i,
    productType: "Fritöz & Airfryer",
    taxonomyQuery: "Fritöz & Airfryer",
  },
];

export function extractScreenSize(raw: string): string | null {
  const m = raw.match(
    /\b(\d{2,3}(?:[.,]\d)?)\s*(?:["”']|inç|inc|inch|ekran(?:lı|li)?)(?=$|[^\p{L}\p{N}])/iu,
  );
  if (m?.[1]) return m[1];
  // "105 ekran" / "140'lık ekran"
  const m2 = raw.match(/\b(\d{2,3})\s*['’]?l[ıi]k\s*ekran\b/i);
  if (m2?.[1]) return m2[1];
  if (looksLikeTelevisionScreenContext(raw)) {
    return typicalTelevisionSizeInText(raw);
  }
  return null;
}

export function extractResolution(raw: string): string | null {
  const fold = raw.toLocaleLowerCase("tr-TR");
  if (/\b8k\b/.test(fold)) return "8K";
  if (/\b4k\b/.test(fold) || /\buhd\b/.test(fold)) return "4K";
  if (/\bfull\s*hd\b/.test(fold) || /\bfhd\b/.test(fold)) return "Full HD";
  if (/\bhd\b/.test(fold)) return "HD";
  return null;
}

function taxonomyHintFromKnownTechProduct(raw: string): {
  productType: string;
  taxonomyNodeId: string | null;
} | null {
  const tech = findTechnologyProduct(raw);
  if (!tech) return null;
  const f = tech.canonical.toLocaleLowerCase("tr-TR");
  let taxonomyQuery: string | null = null;
  let productType: string | null = null;
  if (f.includes("macbook")) {
    taxonomyQuery = "dizüstü bilgisayar";
    productType = "dizüstü bilgisayar";
  } else if (f.includes("ipad")) {
    taxonomyQuery = "tablet";
    productType = "tablet";
  } else if (f.includes("airpods")) {
    taxonomyQuery = "Kulaklık / TWS";
    productType = "kulaklık";
  } else if (
    f.includes("iphone") ||
    f.includes("galaxy") ||
    f.includes("pixel") ||
    f.includes("redmi") ||
    f.includes("poco") ||
    f.startsWith("xiaomi") ||
    f.includes("huawei") ||
    f.includes("honor")
  ) {
    taxonomyQuery = "cep telefonu";
    productType = "cep telefonu";
  }
  if (!taxonomyQuery || !productType) return null;
  const hit = resolveTaxonomyAlias(taxonomyQuery, "technology");
  return {
    productType,
    taxonomyNodeId: hit && !hit.ambiguous ? hit.node.id : null,
  };
}

export function extractProductTypeHint(raw: string): {
  productType: string;
  taxonomyNodeId: string | null;
  /** Düğüm belirsiz olsa da bilinen alan (bkz. aşağıdaki köprü gerekçesi). */
  categoryId?: string | null;
} | null {
  ensureTaxonomyLoaded();
  const specificPhrase = extractTaxonomyProductHint(raw, 2);
  if (specificPhrase) return specificPhrase;
  for (const hint of PRODUCT_HINTS) {
    if (!hint.keys.test(raw)) continue;
    const hit = resolveTaxonomyAlias(hint.taxonomyQuery, hint.categoryId);
    const taxonomyNodeId =
      hit && !hit.ambiguous ? hit.node.id : null;
    return { productType: hint.productType, taxonomyNodeId };
  }

  if (looksLikeTelevisionScreenContext(raw)) {
    const hit = resolveTaxonomyAlias("televizyon");
    return {
      productType: "televizyon",
      taxonomyNodeId: hit && !hit.ambiguous ? hit.node.id : null,
    };
  }

  // Known device identity (catalog) → hardware leaf. Not example-specific:
  // "samsung s24" has no "telefon" token, but findTechnologyProduct already
  // resolved Galaxy S24. TV-size context above wins for "samsung 55".
  const fromKnownDevice = taxonomyHintFromKnownTechProduct(raw);
  if (fromKnownDevice) return fromKnownDevice;

  return extractTaxonomyProductHint(raw);
}

function extractTaxonomyProductHint(raw: string, minWords = 1) {

  // Free-text product leaves: longer phrases beat single tokens
  // (so "ofis koltuğu" is furniture, not a bare "ofis" real-estate leaf).
  const tokens = raw
    .split(/[\s,.;:!?]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const LOCATION_USE_CONTEXT = new Set([
    "ofis",
    "ev",
    "daire",
    "salon",
    "mutfak",
    "konut",
  ]);

  const tryAlias = (phrase: string) => {
    const hit = resolveTaxonomyAlias(phrase);
    if (!hit) return null;
    // In "askılı A kesim gelinlik" the adjective is not an askılık (coat rack).
    if (hit.node.categoryId === "furniture" && foldTr(phrase) === "askili" && /\bgelinlik\b/.test(foldTr(raw))) return null;
    const typeOk =
      hit.node.nodeType === "PRODUCT_TYPE" ||
      hit.node.nodeType === "SERVICE_TYPE" ||
      hit.node.nodeType === "COMMODITY_TYPE" ||
      hit.node.nodeType === "PART_TYPE" ||
      (["GROUP", "SUBCATEGORY"].includes(hit.node.nodeType) && phrase.includes(" ") &&
        hit.node.aliases.some((alias) => alias.toLocaleLowerCase("tr-TR") === phrase.toLocaleLowerCase("tr-TR")));
    if (!typeOk) return null;
    /**
     * BELİRSİZ DÜĞÜM ≠ BELİRSİZ AD (KB-15).
     *
     * "Toplantı masası" taksonomide iki kez tanımlı olduğu için `ambiguous`
     * geliyor ve ifade tamamen atılıyordu; kullanıcı yazdığı hâlde "ne tür
     * mobilya?" diye tekrar soruluyordu. İki adayın da kanonik adı aynıysa
     * ÜRÜN TÜRÜ belirsiz değildir: ad kullanılır, düğüm kimliği ise
     * UYDURULMAZ ve boş bırakılır.
     */
    if (hit.ambiguous && !hit.canonicalNameUnambiguous) return null;
    if (
      LOCATION_USE_CONTEXT.has(phrase.toLocaleLowerCase("tr-TR")) &&
      hasFurnitureObjectNoun(raw)
    ) {
      return null;
    }
    /**
     * ALIAS EŞLEŞMESİNDE KULLANICI İFADESİ YÜZEY KİMLİĞİDİR (FD-10 ile
     * ölçüldü). "kürek sapı" alias'ı "Saplar" yaprağına çözülür; kanonik ad
     * TAKSONOMİ kimliğidir (taxonomyNodeId zaten taşınır) ama kullanıcının
     * yazdığı ürün ifadesi profesyonel metinden silinemez (I43d, I22).
     * İfade kanonik adla aynıysa kanonik büyük/küçük yazım kullanılır;
     * değilse kullanıcının ifadesi AYNEN korunur.
     */
    const phraseIsCanonicalName =
      phrase.toLocaleLowerCase("tr-TR") ===
      hit.node.canonicalName.toLocaleLowerCase("tr-TR");
    return {
      productType: phraseIsCanonicalName ? hit.node.canonicalName : phrase,
      taxonomyNodeId: hit.ambiguous ? null : hit.node.id,
      canonicalExact: phraseIsCanonicalName,
      /**
       * Düğüm kimliği belirsiz olsa bile ALANI bilinir. Aşağı akıştaki
       * kategori-özel köprüler (mobilya/beyaz eşya tür alanları) düğüm
       * kimliğinin ön ekine bakıyordu; belirsizlikte o ön ek yok olunca
       * "Toplantı Masası" mobilya tür alanına hiç geçmiyor ve Pro tarafının
       * filtrelediği alan boş kalıyordu.
       */
      categoryId: hit.node.categoryId ?? null,
    };
  };

  /*
    MALZEME NİTELEYİCİSİ ÜRÜN DEĞİLDİR (ölçüldü 2026-11-30, canlı sitede
    "10.000 adet kraft kutu"). Ağaçta "kraft" yalnız "Kraft karton" malzeme
    düğümüne çözülüyor, "kraft kutu" ise tanımlı değil; tarama malzeme
    düğümünü ürün sayıyor ve kart "Ürün: Kraft" diyordu. Aynı kusur "kraft
    zarf" ve "kraft poşet"te de vardı. Türkçede baş isim sondadır: bir malzeme
    düğümü kendinden sonra gelen bir ismi niteliyorsa ürün o isimdir. Ürün
    kullanıcının ifadesiyle yazılır ("kraft kutu"); düğüm kimliği yalnız baş
    isim malzemenin ait olduğu alt kategorinin adında geçiyorsa verilir,
    yoksa uydurulmaz. Malzeme ayrıca kendi alanına yazılmaya devam eder.
    Malzeme cümlenin sonundaysa ya da ardından sayı/birim/fiil geliyorsa
    ("kraft karton 500 kg") niteleyici değildir ve eski davranış sürer.
  */
  const MATERIAL_GROUP = ":malzeme:";
  const NOT_A_HEAD_NOUN = new Set([
    "adet", "tane", "kg", "ton", "gr", "gram", "metre", "m2", "lazım", "lazim",
    "arıyorum", "ariyorum", "istiyorum", "bakıyorum", "bakiyorum", "için",
    "icin", "ve", "ile", "veya", "olsun", "olacak",
  ]);
  const foldTr = (value: string) =>
    value
      .toLocaleLowerCase("tr-TR")
      .replace(/ç/g, "c")
      .replace(/ğ/g, "g")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ş/g, "s")
      .replace(/ü/g, "u");
  const materialModifierHint = (
    hit: NonNullable<ReturnType<typeof tryAlias>>,
    start: number,
    length: number,
  ) => {
    const nodeId = hit.taxonomyNodeId ?? "";
    if (!nodeId.includes(MATERIAL_GROUP)) return null;
    const next = tokens[start + length];
    if (!next || !/^[a-zçğıöşü]{3,}$/i.test(next)) return null;
    if (NOT_A_HEAD_NOUN.has(next.toLocaleLowerCase("tr-TR"))) return null;
    const subcategoryId = nodeId.split(MATERIAL_GROUP)[0];
    const headInSubcategory = foldTr(subcategoryId).includes(foldTr(next));
    return {
      productType: [...tokens.slice(start, start + length), next]
        .join(" ")
        .toLocaleLowerCase("tr-TR"),
      taxonomyNodeId: headInSubcategory ? subcategoryId : null,
      canonicalExact: false,
      categoryId: hit.categoryId ?? null,
    };
  };
  let materialModifierFallback: ReturnType<typeof materialModifierHint> = null;

  for (let n = Math.min(7, tokens.length); n >= minWords; n--) {
    let aliasFallback: ReturnType<typeof tryAlias> = null;
    for (let i = 0; i + n <= tokens.length; i++) {
      const phrase = tokens.slice(i, i + n).join(" ");
      if (n === 1 && phrase.length < 4) continue;
      const hit = tryAlias(phrase);
      if (!hit) continue;
      const modifier = materialModifierHint(hit, i, n);
      if (modifier) {
        materialModifierFallback ??= modifier;
        continue;
      }
      /**
       * Aynı uzunluktaki n-gramlarda kanonik ad, bağlamlı alias'tan üstündür:
       * "kiralık yalı" alias'ı "Yalı"na giderken, hemen ardından gelen
       * "yalı dairesi" kendi yaprağıdır. İlk eşleşmeye dönmek kısa ürün
       * ailesinin uzun ürünü ezmesine neden olur.
       */
      if (hit.canonicalExact) return hit;
      aliasFallback ??= hit;
    }
    if (aliasFallback) return aliasFallback;
  }
  return materialModifierFallback;
}

/** Strip trailing "marka" from identity tokens like "Arçelik marka". */
export function cleanBrandToken(brand: string | null | undefined): string | null {
  if (!brand?.trim()) return null;
  let b = brand.trim();
  b = b.replace(/\s+marka\b/gi, "").trim();
  // Reject tokens that are clearly product types / categories, not brands
  const fold = b.toLocaleLowerCase("tr-TR");
  if (
    fold === "televizyon" ||
    fold === "tv" ||
    fold === "süpürge" ||
    fold === "supurge" ||
    fold === "emlak" ||
    fold === "gayrimenkul" ||
    fold === "konut" ||
    fold === "ev" ||
    fold === "mobilya" ||
    fold === "ev mobilyası" ||
    fold === "ev mobilyasi" ||
    fold === "ofis mobilyaları" ||
    fold === "ofis mobilyalari" ||
    fold === "web sitesi" ||
    fold === "websitesi" ||
    fold === "yazılım" ||
    fold === "yazilim" ||
    fold === "donanım" ||
    fold === "donanim" ||
    fold === "teknoloji" ||
    fold === "e-ticaret sitesi" ||
    fold === "eticaret sitesi" ||
    fold === "hosting" ||
    fold === "landing page" ||
    fold.includes("hizmet") ||
    fold === "yedek" ||
    fold === "yedek parça" ||
    fold === "yedek parca" ||
    fold === "parça" ||
    fold === "parca" ||
    fold === "otomotiv" ||
    fold === "araç" ||
    fold === "arac" ||
    fold === "ürün" ||
    fold === "urun"
  ) {
    return null;
  }
  return b || null;
}

export function isGenericCompatibilityNoun(
  value: string | null | undefined,
): boolean {
  const fold = value?.trim().toLocaleLowerCase("tr-TR") ?? "";
  return (
    fold === "yedek" ||
    fold === "yedek parça" ||
    fold === "yedek parca" ||
    fold === "parça" ||
    fold === "parca" ||
    fold === "otomotiv" ||
    fold === "araç" ||
    fold === "arac"
  );
}

/**
 * Remove already-expressed request clauses from a parent identity token.
 * "çamaşır makinesi için pompa arıyorum" + part=pompa → "çamaşır makinesi"
 */
export function stripRequestedItemClause(
  identity: string | null | undefined,
  requestedItem?: string | null,
): string | null {
  if (!identity?.trim()) return null;
  let s = identity.trim();
  s = s.replace(/\s*(arıyorum|ariyorum|istiyorum)\s*[.!?]*$/i, "").trim();
  if (requestedItem?.trim()) {
    const item = requestedItem
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s
      .replace(new RegExp(`\\s*için\\s+${item}$`, "i"), "")
      .trim();
  }
  return s || null;
}

/** Reject year-like, bare screen-size, or size+product residue as model. */
export function cleanModelToken(
  model: string | null | undefined,
  opts?: { screenSize?: string | null; productType?: string | null },
): string | null {
  if (!model?.trim()) return null;
  let m = model.trim();
  if (/^(19|20)\d{2}$/.test(m)) return null;
  if (opts?.screenSize && m === opts.screenSize) return null;
  if (/^\d{2,3}$/.test(m) && Number(m) >= 32 && Number(m) <= 120) return null;

  // Strip leading/embedded screen-size phrases: "55 inç …", "65'' …", "55 ekran …"
  m = m
    .replace(
      /^\d{2,3}\s*(?:["”']|inç|inc|inch|ekran(?:lı|li)?)\b\s*/iu,
      "",
    )
    .replace(
      /\b\d{2,3}\s*(?:["”']|inç|inc|inch|ekran(?:lı|li)?)\b/giu,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  const fold = m.toLocaleLowerCase("tr-TR");
  const productNoise = new Set([
    "televizyon",
    "tv",
    "smart",
    "smart tv",
    "qled",
    "oled",
    "inç",
    "inc",
    "inch",
    "ekran",
    "ekranlı",
    "ekranli",
  ]);
  if (!m || productNoise.has(fold)) return null;
  // Residue like "inç televizyon" / "smart tv"
  const tokens = fold.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => productNoise.has(t))) return null;
  if (opts?.productType) {
    const pt = opts.productType.toLocaleLowerCase("tr-TR");
    if (fold === pt || tokens.every((t) => t === pt || productNoise.has(t))) {
      return null;
    }
  }

  if (isConversationStopword(m)) return null;
  if (
    fold.includes("istiyorum") ||
    fold.includes("arıyorum") ||
    fold.includes("ariyorum") ||
    fold.includes("almak")
  ) {
    const stripped = stripRequestedItemClause(m);
    if (!stripped || stripped.toLocaleLowerCase("tr-TR") === fold) return null;
    return stripped;
  }
  if (/\biçin\b/i.test(m)) {
    const stripped = stripRequestedItemClause(m);
    if (stripped && stripped.length < m.length) return stripped;
  }

  // Strip mid-cut product nouns: "Serie 6 ç" ← "Serie 6 çamaşır…"
  // Do NOT strip uppercase model suffixes like "A55 D".
  m = m
    .replace(
      /\s+(?:çamaşır|camasir|bulaşık|bulasik|makinesi|makine|buzdolabı|buzdolabi|televizyon|arıyorum|istiyorum).*$/iu,
      "",
    )
    .replace(/\s+ç$/u, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!m) return null;

  return m;
}
