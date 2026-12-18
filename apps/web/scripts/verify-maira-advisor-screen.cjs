const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const load = createLoader({ "./Advisor.module.css": { __esModule: true, default: {} } });
const { FormAdvisor, AdvisorLaunch } = load("src/components/request/talep/Advisor.tsx");
const advisor = { visible:true, step:"preview", enough:true, free:false, answers:[],
  status:"Bakiyeniz 400 kredi", consentLabel:"Danışmanlığı başlat · 18 kredi", accept:assert.fail };
const render = (Component, props = {}) => renderToStaticMarkup(createElement(Component, {advisor:{...advisor,...props}}));
for (const view of [FormAdvisor, AdvisorLaunch]) {
  const html = render(view);
  assert.match(html, /Talebinizi birlikte netleştirelim mi/);
  assert.match(html, /18 kredi düşer.*yayımlamasanız da iade edilmez/);
  assert.match(html, /aria-describedby=/);
  assert.equal((html.match(/<button/g) || []).length,1);
  assert.doesNotMatch(render(view,{enough:false}), /<button/);
  assert.doesNotMatch(render(view,{free:true,consentLabel:"Ücretsiz danışmanlığı başlat",status:"İki deneme"}),/18 kredi/);
  assert.equal(render(view,{visible:false}),"");
}
const guide={heading:"Kapsam",reason:"Kontrol",check:"Koşullar",alternative:"",spec:"Hazır not"};
const current = {source:{category:"printing"},report:{guide,history:null,historyUnavailable:false}};
const report = render(FormAdvisor,{current,guide,step:"report",status:"18 kredi kullanıldı"});
assert.match(report,/18 kredi kullanıldı/);
assert.match(report,/Hazır not/);
assert.match(report,/yeterli benzer iş bulamadım/);
assert.doesNotMatch(report,/<input|<textarea|[Tt]abaka hesabı|[Ff]arkını hesapla|alternatif fiyat iste|Danışmanlığı başlat/);
const reopen=render(AdvisorLaunch,{current});
assert.match(reopen,/Ek ücret yok/);
assert.doesNotMatch(reopen,/Danışmanlığı başlat/);
console.log("PASS cost disclosure before one consent, trials, insufficient funds, report without calculator, free revisit");
