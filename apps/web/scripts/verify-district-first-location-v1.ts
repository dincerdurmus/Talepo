import assert from 'node:assert/strict';
import { resolveDistrictLocation, parseRealEstateCity, resolveLocationPair } from '@/lib/geo/turkey-districts';
import { realEstateLocationError, realEstateLocationToCity, resolveRealEstateLocationFromSources } from '@/lib/geo/real-estate-location';
import { locationDraftForSelection } from '@/lib/request-composer/v2/location-draft';
import { isLocationSatisfiedForPublish } from '@/lib/request-composer/v2/global-core-profile';
import { parseCreateRequestInput } from '@/server/request/request-schema';
import { syncFromText } from '@/lib/request-composer';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RealEstateLocationFields } from '@/components/request/RealEstateLocationFields';
let passed=0;function check(name:string,fn:()=>void){fn();passed++;console.log('PASS '+name);}
for(const [district,province] of [['Kadıköy','İstanbul'],['Bodrum','Muğla']]) {
 check('plain district resolves '+district,()=>assert.deepEqual(resolveDistrictLocation(district),{il:province,ilce:district}));
 check('city field accepts district '+district,()=>assert.deepEqual(parseRealEstateCity(district),{il:province,ilce:district}));
 check('required gate accepts district '+district,()=>assert(isLocationSatisfiedForPublish({categoryId:'real-estate',districtValue:district})));
 check('manual estate district no province required '+district,()=>assert.equal(realEstateLocationError({il:'',ilce:district,mahalleler:[]}),null));
 check('manual estate canonical display '+district,()=>assert.equal(realEstateLocationToCity({il:'',ilce:district,mahalleler:[]}),`${province} / ${district}`));
 check('manual source completion '+district,()=>assert.equal(resolveRealEstateLocationFromSources({preferManual:true,manual:{il:'',ilce:district,mahalleler:[]}}).il,province));
 check('parsed text retains distinct sources '+district,()=>{
  const s=syncFromText(null,`${district}'de daire arıyorum`).state;
  assert.equal(s.understanding.location?.city?.source,'GEO_CATALOG');
  assert.equal(s.understanding.location?.district?.source,'USER_EXPLICIT');
 });
 for(const category of ['real-estate','furniture']) check('API district-only '+category+' / '+district,()=>{
  const d=parseCreateRequestInput({title:'İhtiyacıma uygun talep',description:'İhtiyacıma uygun seçenekleri satın almak istiyorum.',category:{slug:category,name:category},city:'',district,budget:'20000 TL',quantity:'2 adet',fields:[{key:'city',label:'Konum',type:'text',value:'',required:true}]});
  assert(d.city?.includes(province));assert.equal(d.district,district);assert(d.fields.find(f=>f.key==='city')?.value.includes(province));
 });
}
check('ambiguous Merkez does not guess a province',()=>{assert.equal(resolveDistrictLocation('Merkez'),null);assert.equal(parseRealEstateCity('Merkez'),null);assert(!isLocationSatisfiedForPublish({districtValue:'Merkez'}));});
check('explicit province disambiguates shared district',()=>assert.deepEqual(resolveLocationPair('Bolu','Merkez'),{il:'Bolu',ilce:'Merkez'}));
check('conflicting province and district is rejected',()=>{assert.equal(resolveLocationPair('Ankara','Kadıköy'),null);assert.equal(parseRealEstateCity('Ankara / Kadıköy'),null);});
check('API cannot silently override conflicting province',()=>assert.throws(()=>parseCreateRequestInput({title:'Kiralık daire talebi',description:'Kiralık daire arıyorum.',category:{slug:'real-estate',name:'Emlak'},city:'Ankara',district:'Kadıköy',budget:'25000 TL',fields:[]})));
check('unknown location alone is not a district',()=>{assert.equal(resolveDistrictLocation('Bilmiyorum'),null);assert(!isLocationSatisfiedForPublish({cityValue:'bilmiyorum'}));});
check('district selector works before province selection',()=>{
 const html=renderToStaticMarkup(createElement(RealEstateLocationFields,{il:'',ilce:'',onIlChange:()=>{},onIlceChange:()=>{},onLocationChange:()=>{}}));
 assert(html.includes('İstanbul / Kadıköy'));assert(!html.includes('Önce il seçiniz'));assert(!html.includes('disabled=""'));assert(!html.includes('İl *'));
});
check('editing an answered location restores only the saved province and district', () => {
  const draft = locationDraftForSelection('İstanbul / Kadıköy', false);
  assert.deepEqual(draft.ils, ['İstanbul']);
  assert.equal(draft.ilce, 'Kadıköy');
  assert.equal(draft.filter, '');
  assert.equal(draft.pickIl, false);
  assert(!draft.multiple);
  assert.equal(locationDraftForSelection('Ankara', false).ilce, '__all__');
});
check('editing a nationwide answer and editing multiple provinces are distinct', () => {
  const selection = locationDraftForSelection('İzmir, Bursa', false);
  assert.deepEqual(selection.ils, ['İzmir', 'Bursa']);
  assert.equal(selection.multiple, true);
  assert.equal(selection.all, false);
  assert(locationDraftForSelection('Türkiye geneli', false).all);
  assert(!locationDraftForSelection('Türkiye geneli', true).all);
});
check('an estate district list cannot leak into a single district selector', () => {
  for (const choice of ['Çankaya, Yenimahalle', 'Tümü']) {
    const value = 'Ankara / ' + choice;
    const estate = locationDraftForSelection(value, true);
    assert.deepEqual(estate.ils, ['Ankara']);
    assert.equal(estate.ilce, choice);
    const single = locationDraftForSelection(value, false);
    assert.deepEqual(single.ils, ['Ankara']);
    assert.equal(single.ilce, '__all__');
  }
});
console.log(`${passed} district-first location checks passed.`);
