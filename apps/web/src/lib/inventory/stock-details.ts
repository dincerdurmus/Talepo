export const questions:Record<string,string[]>={
  condition:["Ürünün durumu","Sıfır","İkinci el","Yenilenmiş"],
  warranty:["Garanti","Garantili","Garantisiz"],
  color:["Renk"],storage:["Depolama"],ram:["RAM"],capacity:["Kapasite"],
  material:["Malzeme"],size:["Ölçü"],paperWeight:["Kâğıt gramajı"],capacityKg:["Kapasite (kg)"],
};
export type StockQuestion={key:string;label:string;choices:string[]};
export type Details=Record<string,string>;
export const detailKeys=Object.keys(questions);
export function validKey(k:string){
  return /^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(k)&&!(k in Object.prototype)&&
    !/^(?:prototype|price|sku|notes|stockAuthor|stockPhoto|autoTerms|budget|title|description|quantity|quantityUnit|brand|model|city|district|productType|needType|delivery|contact|email|phone)$/i.test(k);
}
export const neutral=(v:string)=>/^(?:fark\s*etmez|önemli de[gğ]il|önemsiz|garanti gerekmiyor|bilmiyorum|herhangi bir renk|any|__any__|no_preference|unknown)$/u.test(v.trim().toLocaleLowerCase("tr-TR"));
export function productKey(name:string){
  const text=name.normalize("NFC").toLocaleLowerCase("tr-TR").trim()
    .replace(/[.!?]+$/u,"").replace(/\s+(?:satın almak istiyorum|arıyorum|istiyorum|lazım|alacağım)$/u,"")
    .replace(/(?:^|[ ,]+)(?:renk|rengi|marka|model)\s+(?:fark\s*etmez|önemli de[gğ]il)/gu,"")
    .replace(/^\d+\s*(?:adet|tane)\s+/u,"").replace(/\s+/gu," ").trim();
  return text.length>=4&&text.length<=90&&/\p{L}{3}/u.test(text)&&!/[<>@]|\d{7}/.test(text)&&!["ürün","ürünler","diğer","malzeme","hizmet","makine","belirsiz"].includes(text)?text:"";
}
export function cleanDetails(input:unknown):Details{
  const result:Details={};
  if(!input||typeof input!=="object")return result;
  for(const key of Object.keys(input).filter(validKey).slice(0,40)){
    const raw=(input as Details)[key];
    if(typeof raw!=="string"||!raw.trim())continue;
    const value=raw.trim();
    if(value.length>100||/[\r\n]/u.test(value))throw Error("detail");
    result[key]=value;
  }
  return result;
}
const normalize=(s:string)=>s.normalize("NFKC").toLocaleLowerCase("tr-TR").replace(/\s+/g,"").replace(/×/g,"x");
export function detailFit(request:Details,stock:Details,brand:boolean,model:boolean,labels?:Map<string,string>){
  // Product type, quantity and any explicit brand/model have passed strict gates.
  const verified=["Ürün türü","Adet",...(brand?["Marka"]:[]),...(model?["Model"]:[])];
  const unknown:string[]=[];
  for(const key of Object.keys(request).filter(validKey)){
    const want=request[key]?.trim();
    if(!want||neutral(want))continue;
    const actual=stock[key]||(key==="storageCapacity"?stock.storage:key==="storage"?stock.storageCapacity:undefined);
    const label=questions[key]?.[0]||labels?.get(key)||({storageCapacity:"Depolama",cameraPriority:"Kamera",mobileNetwork:"Mobil ağ"} as Details)[key]||(key.startsWith("pg_")?key.slice(3).replaceAll("_"," "):"Ürün özelliği");
    if(!actual){unknown.push(label);continue}
    if(!want.split(/[,;|]/).some(v=>normalize(v)===normalize(actual)))return null;
    verified.push(label);
  }
  return {percent:Math.round(100*verified.length/(verified.length+unknown.length)),verified,unknown};
}
export const DAY_MS=86400000;
export function releaseTime(published:number,authorized:number){
  return Math.max(published,authorized)+DAY_MS;
}
