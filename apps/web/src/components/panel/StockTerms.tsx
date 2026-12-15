"use client";
import {type StockQuestion,questions,type Details} from "@/lib/inventory/stock-details";
import {useEffect,useState} from "react";
import {ImagePlus} from "lucide-react";
import Image from "next/image";

export type Terms = {singleScope?:boolean;details?:Details;photo?:string|null; autoOffer?:boolean;price?:string;days?:number};
export function readTerms(form:HTMLFormElement){
  const data=new FormData(form);
  return {singleScope:data.has("singleScope"),details:Object.fromEntries(Array.from(data.entries()).filter(([k])=>k.startsWith("detail-")).map(([k,v])=>[k.slice(7),v])),autoOffer:data.has("autoOffer"),price:String(data.get("price")||""),days:Number(data.get("days")),photo:data.get("photo")|| (data.has("removePhoto")?null:undefined)};
}
export function StockTerms({item={},product="",creating=false}:{item?:Terms;product?:string;creating?:boolean}){
  const name=product.trim();
  const [loaded,setLoaded]=useState<{showBrandModel?:boolean;categoryId?:string;name:string;list:StockQuestion[];guideNeeded:boolean;failed?:boolean}>();
  const [generate,setGenerate]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(name.length<3)return;
    const abort=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const res=await fetch("/api/company/inventory/questions",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({name,generate:generate===name}),signal:abort.signal});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!Array.isArray(data.list))throw Error();
        if(!abort.signal.aborted)setLoaded({...data,name});
      }catch{if(!abort.signal.aborted)setLoaded({name,failed:true,list:[],guideNeeded:true})}
    },450);
    return ()=>{clearTimeout(timer);abort.abort()};
  },[name,generate,retry]);
  const current=loaded?.name===name?loaded:null;
  const prompts:StockQuestion[]=[...(current?.list??[])];
  for(const key of Object.keys(item.details??{})){
    if(prompts.some(p=>p.key===key||(key==="storage"&&p.key==="storageCapacity")))continue;
    prompts.push({key,label:questions[key]?.[0]??key.replace(/^pg_/,"").replaceAll("_"," "),choices:[]});
  }
  const keys=prompts.map(p=>p.key);
  const [byProduct,setByProduct]=useState<Record<string,Details>>({});
  const answers=byProduct["item:"+name]??item.details??{};
  const setAnswers=(data:Details)=>setByProduct(prev=>({...prev,["item:"+name]:data}));

  const filled=keys.filter(key=>(answers[key]??(key==="storageCapacity"?answers.storage:""))?.trim()).length;
  const [active,setActive]=useState(!!item.autoOffer);
  const [photo,setPhoto]=useState<string|null|undefined>();
  const [error,setError]=useState("");
  const src=photo===undefined?item.photo:photo;
  return <>
    {creating && current?.showBrandModel && <div key={name} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      {(["brand","model"] as const).map(key => <label key={key} className="block min-w-0">
        <span className="text-xs font-medium text-slate-700">{key === "brand" ? "Marka" : "Model"}</span>
        <input name={key} className="mt-1.5 min-w-0 w-full rounded-xl border border-black/10 bg-[#f7f8f6] px-3 py-2.5 text-base" />
      </label>)}
    </div>}
    <section className="mt-6 rounded-[22px] border border-[#dce9e5] bg-[#f5faf8] p-4 text-[#143f39] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Ürün özellikleri</h3>
        <span className="text-xs font-medium text-teal-800">İsteğe bağlı {keys.length? `· ${filled}/${keys.length} yanıt`:""}</span>
      </div>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#46655e]">Bu alanları boş bırakabilirsin. Alıcının istediği bir bilgi eksikse uyum yüzdesi düşebilir. Farklı bir özellik belirtirsen o talebe otomatik teklif gönderilmez.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {!current&&<p role="status" className="text-sm">{name.length<3?"Ürün adını yazınca ilgili sorular burada görünür.":"Ürün soruları hazırlanıyor…"}</p>}
        {current?.failed&&<p role="status">Sorular yüklenemedi. Yine de kaydedebilirsin.</p>}
        {prompts.map(({key,label:title,choices})=>{
          const props={name:"detail-"+key,value:answers[key]??(key==="storageCapacity"?answers.storage:"")??"",className:"mt-1.5 min-h-11 w-full rounded-xl border border-teal-950/10 bg-white px-3 text-base focus:outline-teal-700",
            onChange:(e:{target:{value:string}})=>setAnswers({...answers,[key]:e.target.value})};
          return <label key={key} className="min-w-0 text-sm font-medium">{title}
            {choices.length?<select {...props}><option value="">Belirtilmedi</option>{(answers[key]&&!choices.includes(answers[key])?[answers[key],...choices]:choices).map(x=><option key={x}>{x}</option>)}</select>:
              <input {...props} maxLength={100} placeholder={({color:"Siyah",storage:"256 GB",ram:"8 GB",material:"Meşe",paperWeight:"350 g",capacity:"500 L",size:"80 × 120 cm",capacityKg:"9"} as Details)[key]}/>}
          </label>
        })}
      </div>
      {current?.guideNeeded&&<div className="mt-3 text-sm">
        <button type="button" onClick={()=>{setGenerate(name);setRetry(n=>n+1)}} className="min-h-11 rounded-full border border-teal-800/30 px-4 font-semibold text-teal-900">Ürün rehberinden soru getir</button>
        <p className="mt-1 text-xs">Ürün adıyla yapay zekâ destekli rehbere başvurulur. Özel not ve fiyat gönderilmez.</p>
      </div>}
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
    {active && <>
    {(["services","real-estate","automotive"].includes(current?.categoryId??"")||item.singleScope)&&<label className="flex items-start gap-2 text-sm"><input type="checkbox" name="singleScope" defaultChecked={item.singleScope} className="size-5 shrink-0 accent-teal-800"/>Adet belirtilmeyen taleplerde bu fiyat tek hizmet, araç veya taşınmazın tamamı için geçerlidir.</label>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label>Birim satış fiyatı (TL)<input name="price" type="number" required min="0.01" max="999999999.99" step="0.01" defaultValue={item.price} className="mt-1 w-full rounded-xl border border-black/15 p-3 text-base"/></label>
      <label>Teslim süresi (gün)<input name="days" type="number" required min="1" max="365" defaultValue={item.days} className="mt-1 w-full rounded-xl border border-black/15 p-3 text-base"/></label>
    </div><p className="leading-6 text-slate-600">Alıcı anında erişirse hemen, aksi halde eşleşmeden 24 saat sonra teklifin otomatik gönderilir. Talep ve stok hâlâ uygunsa adet ile birim fiyat çarpılır. Fotoğraf ve teslim süresi teklife eklenir. Teklif kotası ve pazarlık kuralları geçerlidir. İzni kapatmak gönderilmiş teklifleri değiştirmez. Fiyat, teslim süresi veya özellik değişirse bekleme süresi yeniden başlar. Fotoğrafta iletişim bilgisi kullanma.</p></>}
  </fieldset></>;
}
