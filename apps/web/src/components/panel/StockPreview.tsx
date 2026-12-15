"use client";
import {ArrowUpRight,LockKeyhole,LockKeyholeOpen} from "lucide-react";
import {useState,useEffect} from "react";

type Props={freeAt:number;freeCount:number;percent:number;matched:number;missing:number;requestId:string;offersHref:string;within:number;near:number;enabled:boolean;paid:boolean};
export function StockPreview({requestId,offersHref,within,near,enabled,paid,freeAt,freeCount,percent,matched,missing}:Props){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [due,setDue]=useState(false);
  useEffect(()=>{
    const timer=setTimeout(()=>setDue(true),Math.max(0,freeAt-Date.now()));
    return ()=>clearTimeout(timer);
  },[freeAt]);
  const ready=paid||due;
  const when=new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",timeZone:"Europe/Istanbul"}).format(new Date(freeAt));
  async function open(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/requests/"+encodeURIComponent(requestId)+"/stock-access",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:paid?"refresh":due?"due":"simulate49"})
      });
      if(!response.ok)throw Error();
      window.location.assign(offersHref);
    }catch{setError("Teklifler açılamadı. Güncel eşleşmeleri görmek için sayfayı yenile.");setBusy(false)}
  }
  const Icon=ready?LockKeyholeOpen:LockKeyhole;
  const total=within+near;
  return <section aria-label="Gizli Envanter" className="mt-5 overflow-hidden rounded-[26px] border border-[#d8e5e0] bg-white text-[#102c29] shadow-[0_8px_32px_-22px_#0d494449]">
    <div className="grid lg:grid-cols-[1.25fr_1fr]">
      <div className="relative isolate overflow-hidden bg-[#092f31] p-5 text-white sm:p-7">
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#136c65,transparent_65%)]"/>
        <svg aria-hidden="true" className="absolute -right-9 -top-8 -z-10 opacity-30" width="198" height="180" viewBox="0 0 198 180" fill="none">
          {Array.from({length:16},(_,i)=><path key={i} d={`M ${25+i*5} -5 Q 65 ${130-i*4} 212 ${142-i*7}`} stroke="#82ffdb" strokeWidth=".7"/>)}
        </svg>
        <div className="flex items-center gap-2 text-sm font-medium text-[#a4f1d7]"><Icon size={16}/>Gizli Envanter<span aria-hidden="true">·</span>{ready?"Erişim açık":"Kilitli"}</div>
        <h2 className="mt-6 text-balance text-[23px] font-semibold leading-tight tracking-tight sm:text-[27px]">{total} firma talebinle eşleşti</h2>
        <p className="mt-3 text-sm text-teal-50">En yüksek uyum <strong className="ml-1 text-lg text-[#78efc2]">%{percent}</strong></p>
        <p className="mt-1 text-[13px] leading-5 text-teal-100">{matched + missing} ölçütten {matched} tanesi doğrulandı.{missing>0?" Diğer bilgiler eksik.":""}</p>
        <div aria-hidden="true" className="mb-4 mt-6 flex h-1.5 gap-1 overflow-hidden rounded-full">
          {within>0&&<span className="rounded-full bg-[#78efc2]" style={{flex:within}}/>}
          {near>0&&<span className="rounded-full bg-[#adc5ff]" style={{flex:near}}/>}
        </div>
        <div className="grid gap-2 text-sm">
          {within>0&&<p className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full bg-[#78efc2]"/>Bütçen içinde<strong className="ml-auto tabular-nums">{within}</strong></p>}
          {near>0&&<p className="flex items-center gap-2"><span className="size-2 shrink-0 rounded-full bg-[#adc5ff]"/>Bütçenin en fazla %10 üzerinde<strong className="ml-auto tabular-nums">{near}</strong></p>}
        </div>
      </div>
      <div className="flex min-w-0 flex-col justify-center p-5 sm:p-7">
        <p className="text-lg font-semibold tracking-tight">{paid?"Anında erişimin açık":due?"Ücretsiz erişim zamanı geldi":freeCount?"24 saat sonra ücretsiz":"Talep daha erken kapanıyor"}</p>
        <p className="mt-2 text-sm leading-[1.6] text-[#405955]">{ready?"Fiyatı, teslim süresini ve varsa fotoğrafı incele. İstersen karşı teklif ver.":freeCount?"Her teklif eşleşmeden 24 saat sonra, stok ve talep hâlâ uygunsa otomatik gelir. Beklemek için işlem yapmana gerek yok.":"Bu talebin kalan süresi 24 saatlik bekleme süresinden kısa. Ücretsiz teklifler zamanında ulaşamayabilir."}</p>
        {!ready&&freeCount>0&&<p className="mt-2 text-sm font-semibold text-teal-800">İlk ücretsiz teklif · {when}</p>}
        {!ready&&freeCount>0&&freeCount<total&&<p className="mt-1 text-xs">Bazı teklifler talebin kapanışına yetişmeyebilir.</p>}
        {ready?<button onClick={open} disabled={busy} className="mt-3 min-h-12 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white">{paid?"Yeni teklifleri gör":"Ücretsiz teklifleri gör"}</button>:enabled?<details className="group mt-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl bg-[#00695c] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#005649] focus-visible:outline-2 focus-visible:outline-offset-4 [&::-webkit-details-marker]:hidden">
            <span>Anında eriş · 49 TL</span><ArrowUpRight aria-hidden="true" size={18} className="shrink-0 transition-transform group-open:rotate-90"/>
          </summary>
          <p className="my-3 text-sm leading-6">Test ortamı. Para çekilmez. Firma adına otomatik teklifler oluşturulur. Stok ayrılmaz ve sipariş verilmez.</p>
          <button disabled={busy} onClick={open} className="min-h-11 rounded-full bg-teal-900 px-5 text-sm font-semibold text-white">{busy?"Kontrol ediliyor…":paid?"Tekliflere geç":"Test ödemesini onayla"}</button>
        </details>:<p className="mt-3 text-sm">49 TL · Ödeme şu anda kullanılamıyor.</p>}
        <p className="mt-3 text-[13px] leading-5 text-[#506762]">{paid?"Yeni eşleşmeler için tekrar ödeme gerekmez.":due?"Süresi dolan teklifler ücretsiz iletilir.":"49 TL yalnızca bu talepte bekleme süresini kaldırır. Ürün bedeli hariçtir."}</p>
        {error&&<p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      </div>
    </div>
  </section>;
}
