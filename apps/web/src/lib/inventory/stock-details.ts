export const questions={
  condition:["Ürünün durumu","Sıfır","İkinci el","Yenilenmiş"],
  warranty:["Garanti","Garantili","Garantisiz"],
  color:["Renk"],storage:["Depolama"],ram:["RAM"],capacity:["Kapasite"],
  material:["Malzeme"],size:["Ölçü"],paperWeight:["Kâğıt gramajı"],capacityKg:["Kapasite (kg)"],
};
export type Detail=keyof typeof questions;
export type Details=Partial<Record<Detail,string>>;
export const detailKeys=Object.keys(questions) as Detail[];
export function relevantDetails(product:string):Detail[]{
  const text=product.toLocaleLowerCase("tr-TR");
  const base:Detail[]=["condition","color","warranty"];
  if(/telefon|tablet|bilgisayar|laptop|notebook|teknoloji|iphone|galaxy/.test(text))return [...base,"storage","ram"];
  if(/matbaa|baskı|broşür|kartvizit|kağıt|kâğıt/.test(text))return ["material","paperWeight","size","color"];
  if(/çamaşır|kurutma/.test(text))return [...base,"capacityKg"];
  if(/mobilya|sandalye|masa|koltuk/.test(text))return [...base,"material","size"];
  return [...base,"material","capacity","size"];
}

export function cleanDetails(input:unknown):Details{
  const result:Details={};
  if(!input||typeof input!=="object")return result;
  for(const key of detailKeys){
    const raw=(input as Details)[key];
    if(typeof raw!=="string"||!raw.trim())continue;
    const value=raw.trim();
    if(value.length>64 || (questions[key].length>1&&!questions[key].slice(1).includes(value)))throw Error("detail");
    result[key]=value;
  }
  return result;
}
const normalize=(s:string)=>s.normalize("NFKC").toLocaleLowerCase("tr-TR").replace(/\s+/g,"").replace(/×/g,"x");
export function detailFit(request:Details,stock:Details,brand:boolean,model:boolean){
  // Product type, quantity and any explicit brand/model have passed strict gates.
  const verified=["Ürün türü","Adet",...(brand?["Marka"]:[]),...(model?["Model"]:[])];
  const unknown:string[]=[];
  for(const key of detailKeys){
    const want=request[key]?.trim();
    if(!want||/^(fark etmez|garanti gerekmiyor|bilmiyorum|any)$/i.test(want))continue;
    const actual=stock[key];
    if(!actual){unknown.push(questions[key][0]);continue}
    if(!want.split(/[,;|]/).some(v=>normalize(v)===normalize(actual)))return null;
    verified.push(questions[key][0]);
  }
  return {percent:Math.round(100*verified.length/(verified.length+unknown.length)),verified,unknown};
}
export const DAY_MS=86400000;
export function releaseTime(published:number,authorized:number){
  return Math.max(published,authorized)+DAY_MS;
}
