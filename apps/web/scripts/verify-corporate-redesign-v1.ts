/**
 * FİRMA TARAFI YENİ DÜZEN (kurucu, 2026-12-06: "teknoloji firmasına yakışır
 * bir hale gelsin", "tüm sayfa yapısını değiştir, çok eski model bir arayüz";
 * tasarım onayı aynı gün, canvas "Talepo firma tarafı").
 *
 * Mühürlenen kurallar:
 *   A  Firma üst çubuğu logo, firma adı ve planı gösterir; menüdeki
 *      sayfalarda "Geri" düğmesi yoktur. Kişisel panel aynen kalır.
 *   B  Firma profili menüde; logo kapağın üstünde durur.
 *   C  Firma ana sayfası gerçek kayıtlardan beslenir (uydurma sayı yok).
 *   D  Renkli afişleri sadeleştiren kurallar yalnız .tp-corp altında.
 *   E  Talepleri keşfet firmanın kategorileriyle açılır.
 *   F  Fırsat Merkezi yazıları düz Türkçe.
 *
 * Çalıştırma (apps/web): npx tsx --tsconfig tsconfig.json scripts/verify-corporate-redesign-v1.ts
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { filterPanelNavItems, PANEL_NAV_ITEMS } from "../src/components/panel/panel-nav";
import { featuresForPlan } from "../src/lib/membership/entitlements";
import { corporateProfileSteps, corporateRelativeTime } from "../src/server/company/corporate-home-data";
import { bucketOfferTimeline, offerTimelineRanges } from "../src/lib/monetization/offer-timeline";
import { boardColumnOf } from "../src/lib/panel/opportunity-board";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
let kapi = 0;
let sorun = 0;
function ok(name: string, pass: boolean, detail?: unknown) {
  kapi += 1;
  if (pass) console.log(`  ✓ ${name}`);
  else {
    sorun += 1;
    console.log(`  ✗ ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  }
}

const shell = read("src/components/panel/PanelShell.tsx");
const sidebar = read("src/components/panel/FloatingPanelSidebar.tsx");
const home = read("src/components/panel/CorporateHome.tsx");
const homeData = read("src/server/company/corporate-home-data.ts");
const page = read("src/app/panel/page.tsx");
const form = read("src/components/panel/CompanySettingsForm.tsx");
const css = read("src/app/globals.css");
const explore = read("src/app/panel/talepler/page.tsx");
const exploreHome = read("src/components/panel/explore/PanelExploreHome.tsx");
const ops = read("src/components/panel/discovery/CorporateOpportunityCenter.tsx");
const opsPage = read("src/app/panel/firsatlar/page.tsx");
const layout = read("src/app/layout.tsx");
const analysis = read("src/components/panel/AnalyticsDashboard.tsx");

console.log("A) Üst çubuk ve kabuk");
ok("firma hesabında kök .tp-corp sınıfı alır", shell.includes('${isCorporate ? " tp-corp" : ""}'));
const accountMenu = read("src/components/panel/PanelAccountMenu.tsx");
ok("firma üst çubuğunda logo ya da baş harfler", shell.includes("companyMark={isCorporate ? { image: companyLogoUrl, initials: getInitials(companyName, null) }") && accountMenu.includes("companyMark?.initials ?? initials") && accountMenu.includes("companyMark.image"));
ok("firma adı üst çubukta, planı hesap menüsünde", shell.includes("triggerName={isCorporate ? companyName : displayName}") && shell.includes('isCorporate ? "Firma hesabı"') && accountMenu.includes("Plan · {planLabel}"));
ok("kişisel başlıkta sayfa adı ve hesap türü", shell.includes(": pageTitle}") && shell.includes("Bireysel hesap"));
ok("firma sayfalarında otomatik ikinci Geri yok", shell.includes("proTools && !isCorporate && <ToolsBackButton />") && !shell.includes("tp-corp-topbar"));

console.log("B) Firma profili");
const corpNav = filterPanelNavItems(PANEL_NAV_ITEMS, featuresForPlan("PROFESSIONAL"), "corporate").map((i) => i.href);
const personalNav = filterPanelNavItems(PANEL_NAV_ITEMS, featuresForPlan("PROFESSIONAL"), "personal").map((i) => i.href);
ok("firma menüsünde Firma profili var", corpNav.includes("/panel/firma"), corpNav);
ok("kişisel menüde Firma profili yok", !personalNav.includes("/panel/firma"), personalNav);
ok("Firma profili Hesap grubunda", sidebar.includes('pick(["/panel/mesajlar", "/panel/profil", "/panel/firma", "/panel/plan"])'));
ok("sayfa adı Firma profili", shell.includes('return "Firma profili"'));
ok("logo kapağın üstünde (ana sayfa)", /relative z-10 -mt-10[^"]*rounded-\[22px\] border-4 border-white/.test(home));
ok("logo kapağın üstünde (profil formu)", /relative z-10 -mt-10[^"]*border-4 border-white/.test(form));
ok("kapak yoksa desen", home.includes('"tp-dots"') && form.includes('"tp-dots"'));
ok("formda müşteri önizlemesi", form.includes("Müşteriler seni böyle görür") && form.includes('aria-label="Profil önizlemesi"'));

console.log("C) Ana sayfa verisi gerçek");
ok("ana sayfa veriyi corporate-home-data'dan alır", page.includes("loadCorporateHomeData(") && home.includes("data: CorporateHomeData | null"));
ok("sayılar kayıttan: eşleşme ve teklif sayımları", homeData.includes("prisma.requestMatch.count(") && homeData.includes("prisma.offer.count("));
ok("bileşende sabit sayı yok", !/>\s*(24|18|%28|%72)\s*</.test(home));
ok("teklif hakkı planın kotasından", page.includes("entitlements.quota.isUnlimited") && home.includes("Sınırsız teklif"));
const full = corporateProfileSteps({ logoUrl: "x", coverUrl: "x", description: "d", websiteUrl: "w", phone: "p", email: null, city: "İst", categoryCount: 2 });
const empty = corporateProfileSteps({ logoUrl: null, coverUrl: null, description: " ", websiteUrl: null, phone: null, email: null, city: null, categoryCount: 0 });
ok("profil doluluğu: tam %100, boş %0", full.percent === 100 && empty.percent === 0, [full.percent, empty.percent]);
ok("vergi bilgisi doluluğa sayılmaz (müşteriye görünmez)", !full.steps.some((s) => /vergi/i.test(s.label)));
const now = new Date("2026-12-06T12:00:00Z");
ok("göreli zaman", corporateRelativeTime(new Date("2026-12-06T11:48:00Z"), now) === "12 dk önce" && corporateRelativeTime(new Date("2026-12-05T10:00:00Z"), now) === "dün");
ok("Analiz ve Takiplerim kısayolları", home.includes('href="/panel/analiz"') && home.includes('href="/panel/takiplerim"'));

console.log("D) Sadeleştirme yalnız firma hesabında");
// Sonraki genel ana sayfa ve hesap menüsü kuralları firma bloğuna ait değil.
const start = css.indexOf("Firma paneli: tek düzen");
const end = css.indexOf(".talepo-earth-still {", start);
ok("firma bloğunun başlangıcı ve sonraki genel bölüm tanımlı", start >= 0 && end > start);
const block = css.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[^*]*\*\//, "");
const selectors = [...block.matchAll(/(?:^|\})\s*([^{}@]+?)\s*\{/g)].map((m) => m[1]!.trim()).filter((sel) => !/^\d|^from|^to$/.test(sel));
const loose = selectors.filter(
  (sel) => sel !== ".tp-display" && sel !== ".tp-dots" && sel.split(/,(?![^(]*\))/).some((part) => !part.trim().startsWith(".tp-corp")),
);
ok(`bloktaki her seçici .tp-corp altında (${selectors.length} kural)`, selectors.length >= 8 && loose.length === 0, loose);
ok("Analiz ortak panel görünümünde, firma bağlamı korunur", analysis.includes("styles.period") && analysis.includes("workspaceLabel") && !analysis.includes("talepo-my-requests-banner"));
/* 2026-12-14: Space Grotesk artık depodaki tam değişken dosyadan yüklenir (alt küme yok, Türkçe harfler
   dosyada). Derleme Google'dan font indirmez: 13 Aralık'ta iki Hostinger derlemesi bu indirmede düştü. */
ok("başlık yazı tipi Türkçe harfli", /localFont\(\{\s*src:\s*"\.\/fonts\/SpaceGrotesk-Variable\.woff2"/.test(layout));
ok("derleme Google'dan font indirmez", !/["']next\/font\/google["']/.test(layout.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")) && layout.includes('from "next/font/local"'));

console.log("E) Talepleri keşfet");
ok("firma kendi kategorileriyle açılır", explore.includes("prisma.companyCategory.findMany({") && explore.includes("corporate={Boolean(companyId)}"));
ok("firma başlığında Taleplerim bağlantısı yok", /corporate \? \([\s\S]{0,400}firma profilinden/.test(exploreHome));

console.log("F) Düz Türkçe");
for (const word of ["Hunter", "canonical taxonomy filtrelerini", "Lead dağıtımı", "hunter\n"]) {
  ok(`Fırsat Merkezi'nde "${word.trim()}" yok`, !ops.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").includes(word));
}
ok("sayfa başlığı Fırsat Merkezi, 'Workspace' yok", opsPage.includes(">Fırsat Merkezi</h1>") && !/>\s*Workspace\s*</.test(opsPage));

console.log("G) Fırsat panosu");
ok("sütun: teklif yok, atanmamış", boardColumnOf({ assignedToMemberId: null, offerStatus: null }) === "unassigned");
ok("sütun: atanmış, teklif yok", boardColumnOf({ assignedToMemberId: "m1", offerStatus: null }) === "assigned");
ok("sütun: teklif gönderilmiş", boardColumnOf({ assignedToMemberId: "m1", offerStatus: "SUBMITTED" }) === "offered");
ok("sütun: kabul", boardColumnOf({ assignedToMemberId: null, offerStatus: "ACCEPTED" }) === "accepted");
ok("pano varsayılan, liste seçilebilir; atama listede de duruyor", ops.includes('useState<"board" | "list">("board")') && ops.includes("CorporateOpportunityCard") && ops.includes("onAssign={assign}"));

console.log("H) Teklif tablosu");
const offersPage = read("src/app/panel/teklifler/page.tsx");
const table = read("src/components/panel/offer-inbox/OutgoingOfferTable.tsx");
ok("vurgu yalnız erişilebilir bir teklife aitse geçerli", offersPage.includes("offers.find((row) => row.id === highlightOfferId) ?? null"));
ok("tablo yalnız firma hesabında ve geçerli vurgu yokken", offersPage.includes('const showTable = Boolean(workspace) && !highlightOffer && liste !== "kart"'));
ok("satır ayrıntılı karta götürür (teklif vurgusu)", offersPage.includes("buildOutgoingOffersPath({ filter: activeFilter, teklif: offer.id, archiveView })"));
ok("tablo değişiklik yapmaz", !/fetch\(|"use client"/.test(table));
ok("durum kutusu kayıttan (classifyOutgoingOfferInbox)", offersPage.includes("bucket: classifyOutgoingOfferInbox(offer)"));

console.log("I) Teklif akışı grafiği");
const from = new Date("2026-11-06T09:00:00");
const to = new Date("2026-12-06T09:00:00");
const timeline = bucketOfferTimeline(
  [
    { submittedAt: new Date("2026-11-07T10:00:00"), status: "SUBMITTED" },
    { submittedAt: new Date("2026-11-07T11:00:00"), status: "ACCEPTED" },
    { submittedAt: new Date("2026-12-05T11:00:00"), status: "REJECTED" },
    { submittedAt: new Date("2026-10-01T11:00:00"), status: "ACCEPTED" },
    { submittedAt: null, status: "DRAFT" },
  ],
  from,
  to,
);
const totalSubmitted = timeline.reduce((sum, b) => sum + b.submitted, 0);
const totalAccepted = timeline.reduce((sum, b) => sum + b.accepted, 0);
ok("30 gün haftalık dilim", timeline.length >= 4 && timeline.length <= 5, timeline.length);
ok("aralık dışı ve taslak sayılmaz", totalSubmitted === 3 && totalAccepted === 1, [totalSubmitted, totalAccepted]);
ok("7 gün günlük dilim", bucketOfferTimeline([], new Date("2026-11-30T09:00:00"), to).length === 7);
ok("grafik Genel ve Satıcı için, erişilebilir tabloyla", analysis.includes("showOffers = !buyer") && analysis.includes("hasTimeline = showOffers") && analysis.includes('<caption className="sr-only">Teklif akışı</caption>'));
const analyticsServer = read("src/server/monetization/professional-analytics.ts");
const chartSql = analyticsServer.slice(analyticsServer.indexOf("async function getOfferTimeline"), analyticsServer.indexOf("export async function getWorkspacePerformance"));
ok("akış çalışma alanına göre tek toplu sorguda", chartSql.includes('o."submittedById" = ${owner.userId} AND o."companyId" IS NULL') && chartSql.includes('o."companyId" = ${owner.companyId}') && chartSql.includes("GROUP BY 1") && !chartSql.includes("findMany"));
ok("grafik tarih aralığı kartlarla aynı", chartSql.includes('o."submittedAt" >= ${from} AND o."submittedAt" <= ${to}') && chartSql.includes("o.status <> 'DRAFT'"));
const ranges = offerTimelineRanges(from, to);
ok("dilim sınırları birbirine ekli ve aralığı kaplar", ranges.every((r, i) => i === 0 || ranges[i - 1]!.to === r.from) && new Date(ranges.at(-1)!.to).getTime() > to.getTime());

console.log("M) Kusur geri üretilince kırmızı");
const legacyShell = shell.replace('${isCorporate ? " tp-corp" : ""}', "");
ok("tp-corp sınıfı silinince A kırmızı", !legacyShell.includes('${isCorporate ? " tp-corp" : ""}'));
const legacyHome = home.replace("relative z-10 -mt-10", "-mt-10");
ok("logo z-10 silinince B kırmızı", !/relative z-10 -mt-10[^"]*rounded-\[22px\] border-4 border-white/.test(legacyHome));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
