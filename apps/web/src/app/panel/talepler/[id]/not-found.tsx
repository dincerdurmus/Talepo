import Link from "next/link";

export default function UnavailableRequest() {
  return <UnavailableRequestNotice />;
}

export function UnavailableRequestNotice({ categorySlug }: { categorySlug?: string }) {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-teal-900/10 bg-white p-6 text-slate-900">
      <h1 className="text-2xl font-semibold">{categorySlug ? "Talebin süresi doldu" : "Talep şu anda görüntülenemiyor"}</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        {categorySlug
          ? "Bu talep artık teklif almıyor."
          : "Talebin süresi dolmuş, ilan yayından kaldırılmış veya bağlantı geçersiz olabilir."}{" "}
        Daha önce teklif verdiyseniz durumunu Tekliflerim sayfasından kontrol edebilirsiniz.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-4 font-semibold text-white" href={categorySlug
          ? `/panel/talepler?tab=all&category=${encodeURIComponent(categorySlug)}`
          : "/panel/talepler?tab=matched"}>
          {categorySlug ? "Aynı kategorideki açık talepler" : "Size uygun talepler"}
        </Link>
        <Link className="inline-flex min-h-11 items-center px-3 font-semibold text-teal-800 hover:underline" href="/panel/talepler?tab=all">
          Tüm açık talepler
        </Link>
        <Link className="inline-flex min-h-11 items-center px-3 font-semibold text-teal-800 hover:underline" href="/panel/teklifler">
          Tekliflerim
        </Link>
      </div>
    </section>
  );
}
