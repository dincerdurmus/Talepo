"use client";
import {relevantDetails,questions,detailKeys,type Details} from "@/lib/inventory/stock-details";
import {useState} from "react";
import {ImagePlus} from "lucide-react";
import Image from "next/image";

export type Terms = {details?:Details;photo?:string|null; autoOffer?:boolean;price?:string;days?:number};
export function readTerms(form:HTMLFormElement){
  const data=new FormData(form);
  return {details:Object.fromEntries(detailKeys.map(k=>[k,data.get("detail-"+k)])),autoOffer:data.has("autoOffer"),price:String(data.get("price")||""),days:Number(data.get("days")),photo:data.get("photo")|| (data.has("removePhoto")?null:undefined)};
}
export function StockTerms({item={},product=""}:{item?:Terms;product?:string}){
  const keys=relevantDetails(product);
  const [answers,setAnswers]=useState<Details>(item.details??{});
  const filled=keys.filter(key=>answers[key]?.trim()).length;
  const [active,setActive]=useState(!!item.autoOffer);
  const [photo,setPhoto]=useState<string|null|undefined>();
  const [error,setError]=useState("");
  const src=photo===undefined?item.photo:photo;
  return <>
    <section className="mt-6 rounded-[22px] border border-[#dce9e5] bg-[#f5faf8] p-4 text-[#143f39] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Ürün özellikleri</h3>
        <span className="text-xs font-medium text-teal-800">İsteğe bağlı · {filled}/{keys.length} yanıt</span>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#46655e]">Bu alanları boş bırakabilirsin. Alıcının istediği bir bilgi eksikse uyum yüzdesi düşebilir. Farklı bir özellik belirtirsen o talebe otomatik teklif gönderilmez.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {keys.map(key=>{
          const [title,...choices]=questions[key];
          const props={name:"detail-"+key,value:answers[key]??"",className:"mt-1.5 min-h-11 w-full rounded-xl border border-teal-950/10 bg-white px-3 text-base focus:outline-teal-700",
            onChange:(e:{target:{value:string}})=>setAnswers({...answers,[key]:e.target.value})};
          return <label key={key} className="min-w-0 text-sm font-medium">{title}
            {choices.length?<select {...props}><option value="">Belirtilmedi</option>{choices.map(x=><option key={x}>{x}</option>)}</select>:
              <input {...props} maxLength={64} placeholder={({color:"Siyah",storage:"256 GB",ram:"8 GB",material:"Meşe",paperWeight:"350 g",capacity:"500 L",size:"80 × 120 cm",capacityKg:"9"} as Details)[key]}/>}
          </label>
        })}
      </div>
      <p className="mt-4 text-xs leading-5 text-[#46655e]">Uyum her talep için ayrı hesaplanır. Alıcının sormadığı özellikler puanı etkilemez.</p>
    </section>
    <fieldset className="my-4 min-w-0 space-y-3 rounded-2xl border border-black/10 p-4 text-sm">
    <legend className="px-1 font-semibold">Ürün fotoğrafı ve teklif</legend>
    {src && <div className="flex flex-wrap items-center gap-3"><Image unoptimized src={src} width={96} height={96} alt="Ürün önizlemesi" className="rounded-xl object-contain"/>
      <button type="button" className="min-h-11 underline" onClick={()=>{setPhoto(null);setError("")}}>Fotoğrafı kaldır</button></div>}
    <label className="flex min-h-24 cursor-pointer flex-wrap items-center gap-3 rounded-2xl border border-dashed border-teal-800/30 bg-[#f3f9f7] p-4 text-[#123c37] transition-colors hover:bg-[#e8f5ef] focus-within:ring-2 focus-within:ring-teal-700">
      <span className="grid size-11 place-items-center rounded-xl bg-white text-teal-800 shadow-sm"><ImagePlus size={21} aria-hidden="true"/></span>
      <span className="min-w-32 flex-1"><strong>{src?"Fotoğrafı değiştir":"Ürün fotoğrafı ekle"}</strong><span className="mt-1 block text-xs leading-5 text-slate-600">JPG, PNG veya WebP · 3&nbsp;MB sınırı</span></span>
      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={e=>{
        const file=e.target.files?.[0];e.target.value="";if(!file)return;
        if(file.size>3*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.type)){setError("En fazla 3 MB boyutunda JPG, PNG veya WebP seç.");return}
        const reader=new FileReader();setError("Fotoğraf hazırlanıyor…");
        reader.onload=()=>{setPhoto(String(reader.result));setError("")};reader.onerror=()=>setError("Fotoğraf okunamadı.");reader.readAsDataURL(file);
      }}/>
    </label>
    {error && <p role="status">{error}</p>}
    {photo && <input type="hidden" name="photo" value={photo}/>}
    {photo===null && <input type="hidden" name="removePhoto" value="1"/>}
    <label className="flex items-start gap-3 font-semibold"><input type="checkbox" className="size-5 shrink-0 accent-teal-800" name="autoOffer" checked={active} onChange={e=>setActive(e.target.checked)}/>Firmam adına otomatik teklif gönderilsin</label>
    {active && <><div className="grid gap-3 sm:grid-cols-2">
      <label>Birim satış fiyatı (TL)<input name="price" type="number" required min="0.01" max="999999999.99" step="0.01" defaultValue={item.price} className="mt-1 w-full rounded-xl border border-black/15 p-3 text-base"/></label>
      <label>Teslim süresi (gün)<input name="days" type="number" required min="1" max="365" defaultValue={item.days} className="mt-1 w-full rounded-xl border border-black/15 p-3 text-base"/></label>
    </div><p className="leading-6 text-slate-600">Alıcı anında erişirse hemen, aksi halde eşleşmeden 24 saat sonra teklifin otomatik gönderilir. Talep ve stok hâlâ uygunsa adet ile birim fiyat çarpılır. Fotoğraf ve teslim süresi teklife eklenir. Teklif kotası ve pazarlık kuralları geçerlidir. İzni kapatmak gönderilmiş teklifleri değiştirmez. Fiyat, teslim süresi veya özellik değişirse bekleme süresi yeniden başlar. Fotoğrafta iletişim bilgisi kullanma.</p></>}
  </fieldset></>;
}
