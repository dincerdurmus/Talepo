/**
 * YÜZEN PANEL MENÜSÜ (kurucu onayı, 2026-12-06).
 *
 * Kurucu bir tasarım videosu gösterdi (kenardan ayrık ince menü, sağa açılış,
 * yanında asistan paneli) ve "sistemi zorlamayacak, kasmayacak şekilde" web ve
 * telefon için istedi. Önizleme videolarını gördü, "biraz daha transparan"
 * dedi, gerisini onayladı. Bu doğrulayıcı verify-signal-rail-sidebar-v1'in
 * yerini alır: eski menü (CommandPersonalSidebar) kaldırıldı; eskisinin hâlâ
 * geçerli sözleşmeleri (hedefler, rozetler, Pro araç kilitleri, erişilebilirlik,
 * yönetici bağlantısının menüde olmaması) burada taşınır.
 *
 * Kapılar:
 *   A  bağlantı: kişisel hesap yeni menüyü kullanır, firma menüsü değişmez,
 *      telefonda başlıkta menü düğmesi var, alt çubuk durur
 *   B  hedefler ve sıra
 *   C  rozetler (sıfır gizli, 99+ tavanı, ekran okuyucu metni)
 *   D  Pro araçlar: kilitli olan bağlantı değildir
 *   E  kasmama: genişlik animasyonu yok, yalnız transform, opacity ve
 *      clip-path; bulanık cam yok; hareket azaltma; yer tutucu sabit
 *   F  davranış: Esc, sayfa değişince kapanma, Maira gerçek iş yapar
 *   M  kusur geri üretilince kapılar kırmızı
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { filterPanelNavItems, PANEL_NAV_ITEMS } from "../src/components/panel/panel-nav";
import { featuresForPlan } from "../src/lib/membership/entitlements";
import { resolveSignalRailProTools, SIGNAL_RAIL_PRO_TOOLS } from "../src/lib/panel/signal-rail-pro-tools";
import { sayfamCopyHasForbiddenDash } from "../src/lib/panel/sayfam-focus";

const ROOT = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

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

const shell = strip(read("src/components/panel/PanelShell.tsx"));
const menu = strip(read("src/components/panel/FloatingPanelSidebar.tsx"));
const css = read("src/app/globals.css");
const cssBlock = css.slice(css.indexOf(".tp-fsb,"), css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .tp-fsb") + 200);
const accountMenu = read("src/components/panel/PanelAccountMenu.tsx");

console.log("A) Bağlantı");
ok("kişisel hesap yeni menüyü kullanır", shell.includes("<FloatingPanelSidebar"));
ok("eski menü kaldırıldı", !shell.includes("CommandPersonalSidebar") && !existsSync(join(ROOT, "src/components/panel/CommandPersonalSidebar.tsx")));
ok("firma hesabı da yüzen menüyü kullanır (kurucu, 2026-12-06)", !shell.includes("CorporateSidebar") && /company=\{\s*isCorporate/.test(shell));
ok("firma menüsünde logo, ad ve teklif hakkı", menu.includes("company.logoUrl") && menu.includes("company.planLabel") && menu.includes("teklif hakkı") && menu.includes('"Sınırsız teklif"'));
ok("firma menüsünde Yeni talep ve Pro katalog yok", menu.includes("{company ? null : (") && /company\s*\?\s*\[\.\.\.base, \{ title: "Firma"/.test(menu));
ok("firma etkin satırı plan rengiyle", menu.includes('row.active && company ? { background: "var(--plan-primary)" }'));
ok("telefonda menü düğmesi her iki hesapta", !/\{!isCorporate \? \(\s*\/\* Telefonda yüzen menüyü/.test(shell));
ok("telefonda başlıkta menü düğmesi", /onClick=\{\(\) => setMobileNavOpen\(true\)\}/.test(shell) && /aria-label="Menüyü aç"/.test(shell));
ok("telefon menüsü sayfa değişince kapanır", /if \(mobileNavPath !== pathname\) \{\s*setMobileNavPath\(pathname\);\s*setMobileNavOpen\(false\);/.test(shell));
ok("alt gezinme çubuğu durur", shell.includes("lg:hidden") && shell.includes('aria-label="Panel gezinme"'));

console.log("B) Hedefler");
for (const target of ['href="/"', 'href="/talep"', '"/panel"', '"/panel/analiz"', '"/panel/mesajlar"', '"/panel/profil"', '"/panel/plan"', "TALEP_TEKLIF_NAV_HREFS", "resolveSignalRailProTools"]) {
  ok(`menüde ${target}`, menu.includes(target));
}
const order = filterPanelNavItems(PANEL_NAV_ITEMS, featuresForPlan("PROFESSIONAL"), "personal")
  .map((item) => item.href)
  .filter((href) => ["/panel/talepler", "/panel/taleplerim", "/panel/gelen-teklifler", "/panel/teklifler"].includes(href));
ok("talep ve teklif sırası korunur", order.join(",") === "/panel/talepler,/panel/taleplerim,/panel/gelen-teklifler,/panel/teklifler", order);
ok("yönetici bağlantısı menüde yok, hesap menüsünde", !menu.includes('href="/admin"') && accountMenu.includes('href="/admin"'));
ok("etkin satır işaretlenir", menu.includes('aria-current={row.active ? "page" : undefined}') && menu.includes("isPanelNavActive"));

console.log("C) Rozetler");
ok("gelen teklif rozeti", menu.includes('href === "/panel/gelen-teklifler"') && menu.includes("formatPanelCountBadge"));
ok("teklif rozeti", menu.includes('href === "/panel/teklifler"'));
ok("mesaj rozeti", menu.includes('href === "/panel/mesajlar"'));
ok("sıfır rozet gizli", menu.includes("if (count <= 0) return undefined"));
ok("99+ tavanı", menu.includes('count > 99 ? "99+"'));
ok("ekran okuyucu metni", menu.includes("okunmamış") && menu.includes("badgeAriaLabel"));

console.log("D) Pro araçlar");
const standardTools = resolveSignalRailProTools(featuresForPlan("STANDARD"), "/panel");
const proTools = resolveSignalRailProTools(featuresForPlan("PROFESSIONAL"), "/panel/firsatlar");
ok("standart planda hepsi kilitli ve bağlantısız", standardTools.every((tool) => tool.locked && tool.href === null));
ok("profesyonel planda hepsi gerçek bağlantı", proTools.every((tool) => !tool.locked && typeof tool.href === "string"));
ok("kilitli satır bağlantı değildir", menu.includes("row.href && !row.locked ?") && menu.includes('role="group"') && menu.includes('aria-disabled="true"'));
ok("kilit işareti ve ipucu", menu.includes("<Lock") && menu.includes("SIGNAL_RAIL_LOCKED_HINT"));
ok("Pro araç metinlerinde tire yok", SIGNAL_RAIL_PRO_TOOLS.every((tool) => !sayfamCopyHasForbiddenDash(tool.title) && !sayfamCopyHasForbiddenDash(tool.description)));

console.log("E) Kasmama");
const noWidthAnim = (src: string) => !/transition-\[width/.test(src) && !/transition:[^;]*\bwidth\b/.test(src);
ok("menüde genişlik animasyonu yok", noWidthAnim(menu) && noWidthAnim(cssBlock));
ok("kart genişliği sabit", menu.includes("style={{ width: FLOATING_CARD_WIDTH_PX }}") && /FLOATING_CARD_WIDTH_PX = 248/.test(menu));
ok("daraltma kırpmayla", /\.tp-fsb \{[^}]*clip-path: inset\(0 176px 0 0 round 24px\)/.test(cssBlock));
const transitions = [...cssBlock.matchAll(/transition:([^;]+);/g)].map((m) => m[1]!);
const allowed = /^(transform|opacity|clip-path|background-color) /;
ok(
  "geçişler yalnız transform, opacity, clip-path ve renk",
  transitions.every((t) => t.split(/,(?![^(]*\))/).every((part) => allowed.test(part.trim()) || part.trim() === "none !important")),
  transitions,
);
ok("bulanık cam yok", !/backdrop-filter|backdrop-blur/.test(cssBlock) && !/backdrop-blur/.test(menu));
ok("zemin biraz saydam (kurucu)", /rgba\(26, 52, 47, 0\.93\)/.test(cssBlock));
ok("hareket azaltmada geçiş yok", /prefers-reduced-motion: reduce\) \{\s*\.tp-fsb, \.tp-fsb-lbl/.test(css));
ok("masaüstünde yer tutucu sabit", /style=\{\{ width: FLOATING_RAIL_WIDTH_PX \+ 16 \}\}/.test(menu));

console.log("F) Davranış");
ok("Esc kapatır", menu.includes('event.key === "Escape"'));
ok("sayfa değişince menü ve Maira kapanır", /if \(lastPath !== pathname\) \{\s*setLastPath\(pathname\);\s*setOpen\(false\);\s*setMaira\(false\);/.test(menu));
ok("Maira yazılanı yönlendiriciden geçirir (verify-maira-router-v1)", menu.includes("routeMairaInput(text, routeContext)") && menu.includes("router.push(route.href)"));
ok("telefonda Maira açılınca menü incelir", /if \(next && window\.innerWidth < 1024\) setOpen\(false\);/.test(menu));
ok("menü düğmeleri dokunma boyunda", menu.includes("h-11 w-11") && /grid h-11 grid-cols-\[72px_1fr\]/.test(menu));

console.log("M) Kusur geri üretilince kapılar kırmızı");
ok("genişlik animasyonu geri gelirse E kırmızı", !noWidthAnim(`${cssBlock}\n.tp-fsb { transition: width 200ms; }`));
ok("bulanık cam eklenirse E kırmızı", /backdrop-filter/.test(`${cssBlock} .tp-fsb{backdrop-filter:blur(20px)}`));
ok(
  "left ile kaydırma eklenirse E kırmızı",
  !`left 200ms ease`.split(/,(?![^(]*\))/).every((part) => allowed.test(part.trim())),
);

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
