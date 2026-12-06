/**
 * MAIRA YÖNLENDİRMESİ, YAPAY ZEKÂ ADIMI (kurucu, 2026-12-06: "2'yi yapalım").
 *
 * Kural tabanlı yönlendirici (lib/panel/maira-router.ts) emin olamadığı
 * cümleleri buraya gönderir. Ölçüm (2026-12-06): kurallar, ayarlanmadan önce
 * yazılmış 59 cümlenin 4'ünde yanlış yere gitti; kurucu belirsiz cümlelerin
 * yapay zekâyla yorumlanmasını seçti.
 *
 * Model yalnız SINIFLANDIRIR: hedef anahtarlardan birini, "talep", "ilgisiz"
 * ya da "belirsiz" der. Kişiye gösterilen cümleyi model yazmaz; sayfa
 * kendi sabit cümlesini gösterir. İzinli listede olmayan hedef reddedilir.
 * Saf modüldür; ağ çağrısı yalnız `classifyMairaWith` içindedir ve sahte
 * fetch ile çevrimdışı denenir.
 */
import { MAIRA_TARGET_HREFS } from "@/lib/panel/maira-router";

import { callOpenAiJson, type OpenAiJsonConfig } from "./openai-json-core";

/** Yönlendirmenin bildiği bütün hedefler. İstemci bunlardan izinli olanları gönderir. */
const MEANINGS: Record<string, string> = {
  "yeni-talep": "yeni bir talep (ilan) açmak, ama ne arandığı yazılmamış",
  "gelen-teklifler": "kişinin kendi taleplerine firmaların verdiği teklifler",
  "verdigim-teklifler": "kişinin satıcı olarak başkalarının taleplerine verdiği teklifler",
  taleplerim: "kişinin açtığı talepler: görmek, düzenlemek, silmek, kapatmak, süresini uzatmak",
  mesajlar: "firmalarla ya da alıcılarla yazışmalar",
  bildirimler: "bildirimler",
  plan: "üyelik planı, Pro, ücretler, teklif hakkı",
  profil: "hesap bilgileri, şifre, e-posta, telefon, ad, profil fotoğrafı",
  "talepleri-kesfet": "satıcı olarak teklif verebileceği başkalarının taleplerini bulmak",
  analiz: "istatistik ve analiz",
  sayfam: "panelin özet sayfası",
  takiplerim: "firmanın takip ettiği, kaydettiği talepler",
  envanter: "firmanın gizli envanteri: stoktaki ürünleri",
  ekip: "firmanın ekibi: çalışan ve kullanıcı eklemek, çıkarmak, yetki vermek",
  "firma-profili": "firmanın profili: logo, kapak görseli, tanıtım, iletişim, adres, vergi bilgisi",
};

/** Yönlendirmenin bildiği bütün hedefler: sayfa yolu lib'den, anlam buradan. */
export const MAIRA_TARGETS: Record<string, { href: string; meaning: string }> = Object.fromEntries(
  Object.entries(MAIRA_TARGET_HREFS).map(([key, href]) => [key, { href, meaning: MEANINGS[key] ?? key }]),
);

export type MairaAiVerdict =
  | { kind: "navigate"; target: string; href: string }
  | { kind: "request" }
  | { kind: "offtopic" }
  | { kind: "unclear" };

export const MAIRA_ROUTE_SYSTEM = [
  "Sen Talepo'nun panel asistanı Maira'nın yönlendiricisisin. Talepo'da alıcı ihtiyacını tek cümleyle yazar, firmalar teklif verir.",
  "Kişinin panelde yazdığı cümleyi şu dört sonuçtan birine çevir:",
  "1. navigate: Kişi panelde bir sayfaya bakmak ya da hesabıyla ilgili bir iş yapmak istiyor. target olarak verilen hedef anahtarlarından birini seç.",
  "2. request: Kişi bir ürün, hizmet, araç, ev, iş ya da başka bir şey arıyor veya yaptırmak istiyor; bu yeni bir talep olur. target boş kalır.",
  "3. offtopic: Talepo ile ilgisiz bir soru ya da sohbet (hava durumu, döviz, spor, genel bilgi, şaka, şiir). target boş kalır.",
  "4. unclear: Gerçekten anlaşılmıyor ya da iki anlam eşit derecede olası. target boş kalır.",
  "",
  "KURALLAR:",
  "- Yalnız verilen hedef anahtarlarını kullan; yeni anahtar uydurma.",
  "- Tek bir ürün ya da hizmet adı (örn. 'koltuk takımı', 'klima') aranıyor sayılır: request.",
  "- Kişinin kendi talebi, teklifi, mesajı ya da hesabı söz konusuysa request değildir.",
  "- Emin değilsen unclear de; tahmin etme.",
].join("\n");

export const MAIRA_ROUTE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "target"],
  properties: {
    kind: { type: "string", enum: ["navigate", "request", "offtopic", "unclear"] },
    target: { type: ["string", "null"] },
  },
} as const;

export function mairaRouteUserMessage(text: string, allowed: readonly string[]): string {
  return JSON.stringify({
    cumle: text.slice(0, 300),
    hedefler: allowed
      .filter((key) => key in MAIRA_TARGETS)
      .map((key) => ({ anahtar: key, anlam: MAIRA_TARGETS[key]!.meaning })),
  });
}

/** Modelin cevabını güven sınırından geçirir: izinsiz hedef ve bilinmeyen tür "belirsiz" olur. */
export function sanitizeMairaVerdict(raw: Record<string, unknown>, allowed: readonly string[]): MairaAiVerdict {
  const kind = raw.kind;
  if (kind === "request") return { kind: "request" };
  if (kind === "offtopic") return { kind: "offtopic" };
  if (kind === "navigate") {
    const target = typeof raw.target === "string" ? raw.target.trim() : "";
    if (allowed.includes(target) && target in MAIRA_TARGETS) {
      return { kind: "navigate", target, href: MAIRA_TARGETS[target]!.href };
    }
  }
  return { kind: "unclear" };
}

export async function classifyMairaWith(
  config: OpenAiJsonConfig,
  text: string,
  allowed: readonly string[],
  fetcher: typeof fetch = fetch,
): Promise<MairaAiVerdict> {
  const raw = await callOpenAiJson(
    config,
    {
      name: "talepo_maira_route",
      system: MAIRA_ROUTE_SYSTEM,
      user: mairaRouteUserMessage(text, allowed),
      schema: MAIRA_ROUTE_SCHEMA as unknown as Record<string, unknown>,
      /*
       * Model kısa düşünür (reasoning_effort low) ve düşünme bu sınırdan
       * harcanır. Canlıda ölçüldü (2026-12-06): 120'de zor cümleler
       * ("elimde 50 tane fazla palet var") boş cevapla düşüyordu.
       */
      maxTokens: 800,
      timeoutMs: 6_000,
    },
    fetcher,
  );
  return sanitizeMairaVerdict(raw, allowed);
}
