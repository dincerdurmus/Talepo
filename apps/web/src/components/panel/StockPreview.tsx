import Link from "next/link";

export function StockPreview({label,offersHref}:{label:string;offersHref?:string}) {
  return <section aria-label="Ürün eşleşmesi" className="mt-5 rounded-3xl border border-teal-900/15 bg-[#eaf6f1] p-5 text-teal-950 sm:p-6">
    <p className="text-sm font-medium text-teal-800">Talebinle eşleşen ürün</p>
    <h2 className="mt-2 break-words text-xl font-semibold">{label}</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6">Bir firmanın stok bilgisi talebinle eşleşti. Firma fiyat ve teslim süresini teklif verdiğinde görebilirsin.</p>
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">Bu eşleşme ne anlama geliyor?</summary>
      <p className="max-w-2xl leading-6">Ürün türü ve belirtilen özellikler karşılaştırıldı. Bu aşamada fiyat, stok veya teslimat garantisi yok. Teklif geldiğinde Gelen teklifler bölümünde inceleyebilirsin.</p>
    </details>
    {offersHref && <Link href={offersHref} className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4">Gelen teklifleri incele</Link>}
  </section>;
}
