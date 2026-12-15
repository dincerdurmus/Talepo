"use client";
import {LockKeyhole,LockKeyholeOpen} from "lucide-react";
import {useState} from "react";

type Props={requestId:string;offersHref:string;within:number;near:number;enabled:boolean;paid:boolean};
export function StockPreview({requestId,offersHref,within,near,enabled,paid}:Props){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function open(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/requests/"+encodeURIComponent(requestId)+"/stock-access",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:paid?"refresh":"simulate49"})
      });
      if(!response.ok)throw Error();
      window.location.assign(offersHref);
    }catch{setError("Teklifler açılamadı. Güncel eşleşmeleri görmek için sayfayı yenile.");setBusy(false)}
  }
  const Icon=paid?LockKeyholeOpen:LockKeyhole;
  return <section aria-label="Gizli Envanter" className="mt-5 rounded-3xl border border-teal-900/15 bg-[#eaf6f1] p-5 text-teal-950 sm:p-7">
    <div className="flex items-center gap-2 text-sm font-medium text-teal-800"><Icon size={17}/>Gizli Envanter · {paid?"Erişim açık":"Kilitli"}</div>
    <h2 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">{within+near} firmada talebine uygun ürün var</h2>
    <div className="my-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {within>0&&<p><strong className="mr-1 text-lg">{within}</strong> bütçen içinde</p>}
      {near>0&&<p><strong className="mr-1 text-lg">{near}</strong> bütçenin en fazla %10 üzerinde</p>}
    </div>
    <p className="max-w-2xl text-sm leading-6">Firmaların önceden onayladığı teklifleri beklemeden incele. Fiyatı ve teslim süresini karşılaştır, varsa ürün fotoğrafına bak. İstersen karşı teklif ver.</p>
    <div className="mt-5 border-t border-teal-900/15 pt-4">
      <p className="text-sm font-semibold">{paid?"Yeni eşleşmeler için tekrar ödeme gerekmez.":"49 TL · Tek seferlik, yalnızca bu talep için"}</p>
      <p className="mt-1 text-sm leading-6">{paid?"Talebin açık olduğu sürece geçerli.":"Ürün bedeli dahil değildir. Normal teklifler ücretsiz gelmeye devam eder."}</p>
      {enabled?<details className="mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-teal-900 px-5 py-3 text-sm font-semibold text-white">{paid?"Yeni teklifleri gör":"Tekliflerin kilidini aç · 49 TL"}</summary>
        <p className="my-3 text-sm">Test ortamı. Para çekilmez. Firma adına otomatik teklifler oluşturulur. Stok ayrılmaz ve sipariş verilmez.</p>
        <button disabled={busy} onClick={open} className="min-h-11 rounded-full bg-teal-900 px-5 text-sm font-semibold text-white">{busy?"Kontrol ediliyor…":paid?"Tekliflere geç":"Test ödemesini onayla"}</button>
      </details>:<p className="mt-3 text-sm">Ödeme şu anda kullanılamıyor.</p>}
      {error&&<p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
    </div>
  </section>;
}
