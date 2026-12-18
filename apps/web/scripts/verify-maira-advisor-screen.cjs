const assert = require("node:assert/strict");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { createLoader } = require("./lib/isolated-typescript-loader.cjs");
const load = createLoader({ "./Advisor.module.css": { __esModule: true, default: {} } });
const { FormAdvisor, AdvisorLaunch } = load("src/components/request/talep/Advisor.tsx");
const advisor = { visible:true, step:"preview", enough:true, free:false, answers:[],
  status:"Bakiyeniz 400 kredi", consentLabel:"Maira’ya danış · 18 kredi", accept:assert.fail };
const render = (Component, props = {}) => renderToStaticMarkup(createElement(Component, {advisor:{...advisor,...props}}));
for (const view of [FormAdvisor, AdvisorLaunch]) {
  const html = render(view);
  assert.match(html, /Talebinizi birlikte netleştirelim mi/);
  assert.match(html, /Maira danışmanlığı/);
  assert.match(html, /Maira’ya danış · 18 kredi/);
  assert.match(html, /18 kredi düşer.*yayımlamasanız da iade edilmez/);
  assert.match(html, /aria-describedby=/);
  assert.equal((html.match(/<button/g) || []).length,1);
  assert.doesNotMatch(render(view,{enough:false}), /<button/);
  assert.doesNotMatch(render(view,{free:true,consentLabel:"Ücretsiz danışmanlığı başlat",status:"İki deneme"}),/18 kredi/);
  assert.equal(render(view,{visible:false}),"");
}
const {REQUEST_CATEGORIES} = load("src/lib/request-category-engine.ts");
const input = { text:"3+1 kiralık daire arıyorum.", category:"real-estate", budget:"35000", city:"İstanbul", details:"", answers:[] };
for (const view of [FormAdvisor, AdvisorLaunch]) {
  const headings = new Set();
  for (const {id, label} of REQUEST_CATEGORIES) {
    const html = render(view, {input: {...input, category:id, text:label}});
    const heading = html.match(/<h3>([^<]+)<\/h3>/)?.[1];
    assert(heading && !heading.includes("birlikte netleştirelim"), id);
    assert.match(html, /Yeterli veri varsa/);
    assert.equal((html.match(/<button/g) || []).length,1);
    headings.add(heading);
  }
  assert.equal(headings.size, REQUEST_CATEGORIES.length);
  const rent = budget => render(view,{input:{...input,budget}});
  assert.match(rent("35000"), /35\.000 TL’ye aidat da dâhil mi\?/);
  assert.match(rent("₺35.000,50"), /35\.000,50 TL’ye/);
  assert.match(rent("35 000 TRY"), /35\.000 TL’ye/);
  for (const value of [undefined,"Teklifleri görmek istiyorum","30.000–35.000 TL","35.000 USD","0","35.20"]) {
    assert.match(rent(value),/Bütçenize aidat/);
    assert.doesNotMatch(rent(value),/TL’ye/);
  }
  assert.doesNotMatch(render(view,{input:{...input,text:"Satılık arsa arıyorum."}}),/aidat|kirayı/);
  assert.doesNotMatch(render(view,{input:{...input,text:"3+1 kiralık daire, aidat dahil."}}),/aidat da dâhil mi/);
  assert.match(render(view,{input:{...input,category:"services",text:"Web sitesi yaptıracağım."}}),/site bakımı/);
  assert.match(render(view,{input:{...input,category:"printing",text:"1.000 kraft çanta bastıracağım."}}),/Aynı ölçüyle/);
  assert.match(render(view,{input:{...input,category:"automotive",text:"Fren balatası arıyorum."}}),/Parçanın uyumu/);
  assert.match(render(view,{input:{...input,category:"automotive",text:"Periyodik bakım arıyorum."}}),/işçilik/);
  assert.match(render(view,{input,failure:"Kredi düşülmedi."}),/role="alert">Kredi düşülmedi./);
}
const guide={heading:"Kapsam",reason:"Kontrol",check:"Koşullar",alternative:"",spec:"Hazır not"};
const current = {source:{category:"printing"},report:{guide,history:null,historyUnavailable:false}};
const report = render(FormAdvisor,{current,guide,step:"report",status:"18 kredi kullanıldı"});
assert.match(report,/18 kredi kullanıldı/);
assert.match(report,/Hazır not/);
assert.match(report,/yeterli benzer iş bulamadım/);
assert.doesNotMatch(report,/<input|<textarea|[Tt]abaka hesabı|[Ff]arkını hesapla|alternatif fiyat iste|Danışmanlığı başlat|Maira’ya danış/);
const reopen=render(AdvisorLaunch,{current});
assert.match(reopen,/Ek ücret yok/);
assert.doesNotMatch(reopen,/Danışmanlığı başlat|Maira’ya danış/);
console.log("PASS all category invitations, guarded budgets, cost disclosure before one consent, trials, insufficient funds, report without calculator, free revisit");
