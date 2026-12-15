const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");

let tab = "";
let companies = [];
const empty = () => null;
const load = createLoader({
  "next/navigation": { useSearchParams: () => new URLSearchParams({ sekme: tab }) },
  "@/lib/prisma": { prisma: { companyMember: {
    findMany: async ({ where }) => {
      assert.deepEqual(where, {
        userId: "actor",
        status: "ACTIVE",
        company: { deletedAt: null, status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] } },
      });
      return companies.map((company) => ({ company }));
    },
  } } },
  "@/components/panel/ProfileEditor": { ProfileEditor: empty },
  "@/components/panel/CompanyCategoriesForm": { CompanyCategoriesForm: empty },
  "./ProfileIdentityHero": { ProfileIdentityHero: empty },
  "./ProfileSecurityPanel": { ProfileSecurityPanel: empty },
  "./ProfileTrustPanel": { ProfileTrustPanel: empty },
  "./ProfileAccountPanel": { ProfileAccountPanel: empty },
});

async function main() {
  const { CompanyWorkspaceOptions } = load("src/components/panel/CompanyWorkspaceOptions.tsx");
  for (const destination of ["/panel/firma", "/panel/ekip", "/panel/envanter"]) {
    companies = [];
    const options = () => CompanyWorkspaceOptions({ userId: "actor", destination });
    assert.equal(renderToStaticMarkup(await options()), "");
    companies = [{ id: "one", name: "Birinci" }, { id: "two", name: "İkinci" }];
    const picker = await options();
    assert.equal(picker.props.destination, destination);
    const html = renderToStaticMarkup(picker);
    assert.ok(html.includes('<option value="one">Birinci</option>'));
    assert.ok(html.includes('<option value="two">İkinci</option>'));
  }

  const { ProfilePageContent } = load("src/components/panel/profile/ProfilePageContent.tsx");
  for (tab of ["profil", "guven", "giris", "hesap", "unknown", ""]) {
    const selected = tab && tab !== "unknown" ? tab : "profil";
    const profile = React.createElement(ProfilePageContent, { hero: {}, account: {} });
    const html = renderToStaticMarkup(profile);
    const active = html.match(/<button[^>]*aria-selected="true"[^>]*>/g);
    assert.equal(active.length, 1);
    assert.ok(active[0].includes('aria-controls="profil-icerik-' + selected + '"'));
    assert.ok(active[0].includes('tabindex="0"'));
    assert.ok(html.includes('aria-labelledby="profil-sekme-' + selected + '"'));
    assert.ok(html.includes('href="/panel/firma"'));
    const personal = renderToStaticMarkup(React.cloneElement(profile, { serviceAreas: { initialSlugs: [], aiEnabled: false } }));
    assert.ok(!personal.includes('href="/panel/firma"'));
  }
  console.log("PASS — three workspace destinations and six profile tab states (database-free)");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
