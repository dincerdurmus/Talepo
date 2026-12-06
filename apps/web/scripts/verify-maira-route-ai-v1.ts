/**
 * MAIRA YÖNLENDİRMESİ, YAPAY ZEKÂ ADIMI (kurucu, 2026-12-06: "2'yi yapalım").
 *
 * Kurallar emin olamadığında (yalnız bir ad, panelle ilgisiz görünen soru)
 * sayfa cümleyi yapay zekâya sorar. Bu kapı çevrimdışı koşar (sahte fetch):
 *   A  güven sınırı: model yalnız izinli hedeflerden birini seçebilir;
 *      bilinmeyen hedef ya da tür "belirsiz" olur
 *   B  hangi cümleler sorulur: yalnız kuralların emin olmadıkları
 *   C  sayfa: Maira'nın cümlesi sabittir, model metni gösterilmez; zaman
 *      aşımında ve hatada kuralların seçenekleri kalır; istemci sunucu
 *      koduna dokunmaz
 *   D  uç: köken kontrolü, hız sınırı, uzunluk ve anahtar biçimi
 *   M  kusur geri üretilince kapılar kırmızı
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { allowedMairaTargets, routeMairaInput, type MairaRouteContext } from "../src/lib/panel/maira-router";
import { classifyMairaWith, MAIRA_TARGETS, sanitizeMairaVerdict } from "../src/server/ai/maira-route-core";

const ROOT = join(__dirname, "..");
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p: string) => strip(readFileSync(join(ROOT, p), "utf8"));

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean, detay?: unknown) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}${detay === undefined ? "" : ` — ${JSON.stringify(detay).slice(0, 200)}`}`);
  }
}

async function main() {
  const ctx: MairaRouteContext = {
    hrefs: new Set(["/panel", "/panel/taleplerim", "/panel/gelen-teklifler", "/panel/mesajlar", "/panel/profil", "/panel/plan", "/panel/talepler"]),
    pro: { firsatlar: false, takip: false },
  };
  const allowed = allowedMairaTargets(ctx);

  console.log("A) Güven sınırı");
  ok("izinli hedefler menüden gelir", allowed.includes("taleplerim") && !allowed.includes("verdigim-teklifler") && allowed.includes("yeni-talep"), allowed);
  ok("izinli hedef kabul edilir", JSON.stringify(sanitizeMairaVerdict({ kind: "navigate", target: "mesajlar" }, allowed)) === JSON.stringify({ kind: "navigate", target: "mesajlar", href: "/panel/mesajlar" }));
  ok("menüde olmayan hedef belirsiz olur", sanitizeMairaVerdict({ kind: "navigate", target: "verdigim-teklifler" }, allowed).kind === "unclear");
  ok("uydurma hedef belirsiz olur", sanitizeMairaVerdict({ kind: "navigate", target: "/admin" }, allowed).kind === "unclear");
  ok("bilinmeyen tür belirsiz olur", sanitizeMairaVerdict({ kind: "delete_account" }, allowed).kind === "unclear");
  ok("talep ve ilgisiz geçer", sanitizeMairaVerdict({ kind: "request", target: null }, allowed).kind === "request" && sanitizeMairaVerdict({ kind: "offtopic", target: null }, allowed).kind === "offtopic");
  ok("her hedefin bir anlamı var", Object.values(MAIRA_TARGETS).every((t) => t.meaning.length > 3 && t.href.startsWith("/")));

  const fake = ((verdict: unknown) =>
    (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(verdict) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch);
  const viaModel = await classifyMairaWith({ enabled: true, apiKey: "test-key-0123456789" }, "koltuk takımı", allowed, fake({ kind: "navigate", target: "admin" }));
  ok("model yolu da aynı süzgeçten geçer", viaModel.kind === "unclear", viaModel);
  const viaModel2 = await classifyMairaWith({ enabled: true, apiKey: "test-key-0123456789" }, "satıcıyla nasıl yazışırım", allowed, fake({ kind: "navigate", target: "mesajlar" }));
  ok("model geçerli hedefi döndürür", viaModel2.kind === "navigate" && viaModel2.href === "/panel/mesajlar", viaModel2);

  console.log("B) Yalnız emin olunmayan cümleler sorulur");
  const asks = (text: string) => {
    const route = routeMairaInput(text, ctx);
    return route.kind === "choose" && route.askAi === true;
  };
  ok("yalnız ad sorulur", asks("koltuk takımı"));
  ok("ilgisiz görünen soru sorulur", asks("hava durumu nasıl?"));
  ok("açık sayfa sorusu sorulmaz", !asks("Gelen tekliflerim nerede?"));
  ok("açık talep sorulmaz", !asks("oyuncu masası arıyorum"));
  ok("selam sorulmaz", !asks("merhaba"));
  ok("tekliflerim sorusu sorulmaz (bilinçli seçenek)", !asks("tekliflerim"));
  ok("şikâyet sorulmaz", !asks("şikayet etmek istiyorum"));
  ok("harfsiz yazı sorulmaz", !asks("123"));

  console.log("C) Sayfa");
  const menu = read("src/components/panel/FloatingPanelSidebar.tsx");
  ok("yalnız askAi olan seçenekte sorar", menu.includes('if (route.kind === "choose" && route.askAi)'));
  ok("Maira'nın cümlesi sabit (model metni gösterilmez)", menu.includes("mairaSayForHref(verdict.href)") && !/verdict\.say/.test(menu));
  ok("zaman aşımında vazgeçer", /window\.setTimeout\(\(\) => controller\.abort\(\), 6_500\)/.test(menu));
  ok("hata ve belirsizlikte kuralların seçenekleri kalır", /\} else \{\s*applyRoute\(text, fallback\);\s*\}/.test(menu) && /catch \{\s*applyRoute\(text, fallback\);/.test(menu));
  ok("beklerken düşünüyor işareti", menu.includes('aria-label="Maira düşünüyor"'));
  ok("istemci sunucu koduna dokunmaz", !/from "@\/server\//.test(menu) && !/from "@\/server\//.test(read("src/lib/panel/maira-router.ts")));

  console.log("D) Uç");
  const route = read("src/app/api/maira-route/route.ts");
  ok("köken kontrolü", route.includes('return reply({ ok: false, code: "origin" }, 403)'));
  ok("dakikalık ve günlük sınır", route.includes('"maira.route.min"') && route.includes('"maira.route.day"'));
  ok("cümle uzunluğu sınırlı", route.includes("text.length < 2 || text.length > 300"));
  ok("hedef anahtarı biçimi sınırlı", route.includes("/^[a-z-]{2,30}$/u"));
  const server = read("src/server/ai/maira-route.ts");
  ok("günlük tavan ve önbellek", server.includes("DAILY_CAP") && server.includes("cache.get(cacheKey)"));
  ok("öğrenme kaydında cümle yok", /console\.info\("\[maira-route\]", JSON\.stringify\(\{ kind: verdict\.kind, target/.test(server) && !/console\.info\([^)]*text/.test(server));
  ok("kapatma anahtarı", server.includes("TALEPO_AI_MAIRA_ROUTE_ENABLED"));

  console.log("M) Kusur geri üretilince kapılar kırmızı");
  ok("süzgeç izinsiz hedefi geçirirse A kırmızı", ((): boolean => {
    const lenient = (raw: Record<string, unknown>) => ({ kind: raw.kind, target: raw.target });
    return lenient({ kind: "navigate", target: "admin" }).target !== undefined && sanitizeMairaVerdict({ kind: "navigate", target: "admin" }, allowed).kind === "unclear";
  })());
  ok("model metni gösterilirse C kırmızı", /verdict\.say/.test(`${menu}\nsetExchange({ say: verdict.say })`));

  console.log(`\nkapi=${kapi} sorun=${sorun}`);
  console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
  process.exit(sorun === 0 ? 0 : 1);
}

void main();
