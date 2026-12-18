/**
 * Responsive web bottom nav (narrow screen, not native app).
 * Run: npx tsx scripts/verify-responsive-web-nav-v1.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

import { CorporateHome } from "../src/components/panel/CorporateHome";
import { PanelShell } from "../src/components/panel/PanelShell";

import {
  getResponsiveBottomNavVariant,
  filterPanelNavItems,
  panelMairaHrefs,
  PANEL_NAV_ITEMS,
} from "../src/components/panel/panel-nav";
import { routeMairaInput } from "../src/lib/panel/maira-router";
import { featuresForPlan } from "../src/lib/membership/entitlements";

let pass = 0;
let fail = 0;
const errors: string[] = [];

function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${name}`);
  } else {
    fail += 1;
    const msg = detail ? `${name}: ${detail}` : name;
    errors.push(msg);
    console.log(`FAIL — ${msg}`);
  }
}

const root = join(__dirname, "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const shell = read("src/components/panel/PanelShell.tsx");
/* Kişisel menü 2026-12-06'da yüzen menüye geçti (kurucu onayı): FloatingPanelSidebar. */
const commandSidebar = read("src/components/panel/FloatingPanelSidebar.tsx");
const proCatalog = read("src/lib/panel/signal-rail-pro-tools.ts");
const nav = read("src/components/panel/panel-nav.ts");
const sayfamHome = read("src/components/panel/sayfam/PanelSayfamHome.tsx");
const navItems = read("src/components/panel/panel-nav.ts");
const layout = read("src/app/layout.tsx");
const corporateHome = read("src/components/panel/CorporateHome.tsx");

const standard = featuresForPlan("STANDARD");
const professional = featuresForPlan("PROFESSIONAL");

console.log("\n=== VARIANT AUTHORITY ===\n");
{
  check(
    "standard personal stays standard nav",
    getResponsiveBottomNavVariant(standard, "personal") === "standard",
  );
  check(
    "professional personal uses professional nav",
    getResponsiveBottomNavVariant(professional, "personal") === "professional",
  );
  check(
    "professional company uses professional nav",
    getResponsiveBottomNavVariant(professional, "corporate") === "professional",
  );
  check(
    "standard has no Fırsatlar entitlement",
    standard.hot_opportunities !== true,
  );
}

console.log("\n=== PANEL SHELL BOTTOM BAR ===\n");
{
  check("uses getResponsiveBottomNavVariant", shell.includes("getResponsiveBottomNavVariant"));
  check("professional Fırsatlar item", shell.includes('label="Fırsatlar"') && shell.includes('href="/panel/firsatlar"'));
  check("professional Tekliflerim item", shell.includes('label="Tekliflerim"') && shell.includes('href="/panel/teklifler"'));
  check("standard Talepler marketplace kept", shell.includes('href="/panel/talepler"') && shell.includes('label="Keşfet"') && shell.includes("Talepleri keşfet"));
  check("standard Profil kept", shell.includes('label="Profil"'));
  check("create CTA still /talep for personal", shell.includes('href={isCorporate ? "/panel/talepler" : "/talep"}'));
  check("lg:hidden only", shell.includes("lg:hidden"));
  check("no Radar bottom item", !shell.includes('label="Radar"') && !shell.includes('label="Talepo Radar"'));
  check("no OI bottom item", !shell.includes('label="Teklif Zekâsı"'));
  check("min-h-11 mobile targets", shell.includes("min-h-11"));
  check("safe-area padding", /\.tp-panel-body\s*\{[^}]*padding-bottom:[^}]*env\(safe-area-inset-bottom/.test(read("src/app/panel/panel-shell.css")));
  check("aria-current on MobileLink", shell.includes('aria-current={active ? "page" : undefined}'));
  check("isNavActive strips query", shell.includes("isPanelNavActive") && nav.includes('href.split("?")[0]'));
}

console.log("\n=== DESKTOP SIGNAL RAIL ===\n");
{
  check("FloatingPanelSidebar wired in shell", shell.includes("<FloatingPanelSidebar"));
  check("Pro Araçlar in signal rail", commandSidebar.includes("Pro Araçlar"));
  check(
    "desktop Takip tool",
    proCatalog.includes('title: "Takip"') ||
      commandSidebar.includes('title: "Takip"'),
  );
  check(
    "desktop Analiz tool",
    commandSidebar.includes('"/panel/analiz"') ||
      commandSidebar.includes('title: "Analiz"'),
  );
  check(
    "desktop Fırsatlar tool",
    proCatalog.includes('title: "Fırsatlar"') ||
      commandSidebar.includes('title: "Fırsatlar"'),
  );
  check("plan link in rail", commandSidebar.includes('"/panel/plan"'));
  /* 2026-12-06: yüzen menü daralma durumunu saklamaz; firma hesabı da aynı menüyü kullanır. */
  check("floating menu for personal and company", shell.includes("<FloatingPanelSidebar") && shell.includes("company={") && !shell.includes("<CorporateSidebar"));
  check("rail hover tooltip + open state", commandSidebar.includes("showTip") && commandSidebar.includes("setOpen("));
  check("no asistan sidebar", !commandSidebar.includes("/panel/asistan"));
  check(
    "Takip is a catalogued pro tool; Radar is not top-level",
    proCatalog.includes('title: "Takip"') &&
      proCatalog.includes("/panel/firsatlar?view=tracking") &&
      !proCatalog.includes('title: "Talepo Radar"'),
  );
  check(
    "no /panel/asistan in PANEL_NAV_ITEMS",
    !PANEL_NAV_ITEMS.some((item) => item.href === "/panel/asistan"),
  );
}

console.log("\n=== SECONDARY ACCESS ===\n");
{
  const railHas = (label: string) =>
    navItems.includes(`label: "${label}"`) || commandSidebar.includes(`"${label}"`);
  check(
    "Sayfam metrics link gelen teklifler",
    sayfamHome.includes('href: "/panel/gelen-teklifler"') ||
      sayfamHome.includes('href="/panel/gelen-teklifler"'),
  );
  check("Signal rail has Takiplerim", railHas("Takiplerim"));
  check("Signal rail has Analiz", railHas("Analiz"));
  check("Signal rail has Profil", railHas("Profil") || navItems.includes("/panel/profil"));
  check("Signal rail has Gelen teklifler", railHas("Gelen teklifler"));
  check("company home Analiz link", corporateHome.includes('href="/panel/analiz"'));
  check("company home Takiplerim link", corporateHome.includes('href="/panel/takiplerim"'));
}

console.log("\n=== VIEWPORT / WEB ONLY ===\n");
{
  check("viewportFit cover", layout.includes("viewportFit") && layout.includes('"cover"'));
  check("no react-native", !nav.includes("react-native") && !shell.includes("react-native"));
}

console.log("\n=== RENDERED WORKSPACES ===\n");
for (const mode of ["personal", "corporate"] as const) {
  for (const planTier of ["STANDARD", "PROFESSIONAL"] as const) {
    const company = mode === "corporate";
    const features = featuresForPlan(planTier);
    const name = mode + " " + planTier;
    const hrefs = panelMairaHrefs(filterPanelNavItems(PANEL_NAV_ITEMS, features, mode));
    const route = routeMairaInput("Bildirimlerim nerede?", { hrefs, company, pro: { firsatlar: features.hot_opportunities, takip: features.saved_searches } });
    check(name + " Maira opens header notifications", route.kind === "navigate" && route.href === "/panel/bildirimler");
    const renderPanel = (path: string, query = "") => renderToStaticMarkup(
      h(AppRouterContext.Provider, { value: {} as AppRouterInstance },
        h(PathnameContext.Provider, { value: path },
          h(SearchParamsContext.Provider, { value: new URLSearchParams(query) },
            h(PanelShell, {
              user: { id: "1", name: "Test", email: null, image: null, platformRole: "USER" },
              workspace: { mode, planTier, planLabel: planTier, quotaUnlimited: true, quotaRemaining: null },
              features,
              unreadMessages: 3,
              unreadNotifications: 0,
              unreadOutgoingOfferEvents: 4,
              children: null,
            }),
          ),
        ),
      ),
    );
    if (!company && features.hot_opportunities) {
      const tracking = renderPanel("/panel/firsatlar", "view=tracking").split('id="panel-sidebar"')[1]?.split("</nav>")[0] ?? "";
      check(name + " tracking highlights one row", (tracking.match(/aria-current="page"/g) ?? []).length === 1 && /aria-label="Takip"[^>]*aria-current="page"/.test(tracking));
    }
    const rendered = renderPanel("/panel/talepler");
    const details = [
      "/panel/analiz", "/panel/talepler/a", "/panel/talepler/a/teklif",
      "/panel/taleplerim/a/duzenle", "/panel/firma/yeni", "/panel/ekip",
      "/panel/envanter", "/panel/asistan", "/panel/profil/abc",
      "/panel/firma-profil/abc", "/panel/plan/odeme", "/panel/bildirimler/r/42",
    ];
    for (const url of details) {
      const html = renderPanel(url);
      const header = html.match(/<header class="tp-panel-band tp-panel-band-dark">[\s\S]*?<\/header>/g) ?? [];
      check(name + " shared navigation on " + url,
        header.length === 1 &&
        header[0].includes('class="tp-panel-brand"') &&
        header[0].includes('aria-label="Hesap menüsü"') &&
        header[0].includes(company ? 'Firma hesabı' : 'Bireysel hesap') &&
        html.includes('tp-panel-page') && !html.includes('>Geri<') &&
        !html.includes("tp-corp-topbar"));
    }
    for (const path of ["/panel", "/panel/profil", "/panel/taleplerim", "/panel/mesajlar", "/panel/teklifler"]) {
      const html = renderPanel(path);
      check(name + " keeps its own layout " + path, html.includes("tp-panel-brand") && !html.includes("tp-panel-page"));
    }
    const followed = renderPanel("/panel/talepler", "from=takiplerim");
    const brandHref = (html: string) => html.match(/<a [^>]*class="tp-panel-brand"[^>]*>/)?.[0];
    check(name + " marketplace brand returns to its source",
      !!brandHref(followed)?.includes('href="/panel/takiplerim"') &&
      !!brandHref(rendered)?.includes('href="/panel"'));
    const bar = rendered.split('aria-label="Panel gezinme"')[1]?.split("</nav>")[0] ?? "";
    const destinations = [...bar.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    check(name + " has five distinct mobile destinations", destinations.length === 5 && new Set(destinations).size === 5);
    check(name + " primary action matches workspace", destinations[2] === (company ? "/panel/talepler" : "/talep"));
    check(name + " personal links stay personal", rendered.includes('href="/panel/taleplerim"') === !company && rendered.includes('href="/panel/gelen-teklifler"') === !company);
    check(name + " mobile action matches active request list", (bar.match(/aria-current="page"/g) ?? []).length === (company || planTier === "STANDARD" ? 1 : 0));
    if (company) {
      check(name + " mobile company offer badge", bar.includes('href="/panel/teklifler"') && bar.includes("okunmamış 4 teklif"));
      check(name + " no personal profile in mobile bar", !bar.includes('href="/panel/profil"'));
    }
  }
}

for (const [owner, team] of [[true, true], [false, true], [false, false]]) {
  const home = renderToStaticMarkup(h(CorporateHome, {
    companyName: "Firma", greetingName: null, planLabel: "Test", unreadMessages: 0,
    quota: { unlimited: true, remaining: null }, canManageProfile: owner, canViewTeam: team, canTrack: team,
    data: {
      company: { id: "f", name: "Firma", logoUrl: null, coverUrl: null, isVerified: false, location: null, categoryNames: [], memberCount: 1 },
      profile: { percent: 0, steps: [{ key: "logo", label: "Logo", done: false }] },
      metrics: { matchedOpen: 0, offersTotal: 1, offersWaiting: 0, offersAccepted: 1 },
      requests: [], team: [],
    },
  }));
  const name = owner ? "owner" : team ? "read-only" : "without team";
  check(name + " edit actions match role", ["Profili tamamla", "Kategorileri düzenle", "Kapak görseli ekle"].every((label) => home.includes(label) === owner));
  check(name + " team and tracking shortcuts match features", home.includes('href="/panel/ekip"') === team && home.includes('href="/panel/takiplerim"') === team);
  check(name + " team management matches role", home.includes("Ekibi yönet") === (owner && team) && home.includes("Ekibi gör") === (!owner && team));
  check(name + " accepted KPI filters offers", home.includes('href="/panel/teklifler?durum=kabul"'));
}

if (fail > 0) {
  console.log(`\nFAILED ${fail}/${pass + fail}`);
  for (const error of errors) console.log(` - ${error}`);
  process.exit(1);
}

console.log(`\nOK ${pass}/${pass + fail} — responsive web nav V1`);
