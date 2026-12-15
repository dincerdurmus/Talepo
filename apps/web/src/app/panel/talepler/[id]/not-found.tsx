import Link from "next/link";

export default function UnavailableRequest() {
  return (
    <section className="mx-auto max-w-xl rounded-3xl border border-teal-900/10 bg-white p-6 text-slate-900">
      <h1 className="text-2xl font-semibold">Talep şu anda görüntülenemiyor</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Talebin süresi dolmuş, ilan yayından kaldırılmış veya bağlantı geçersiz olabilir.
        Daha önce teklif verdiyseniz durumunu Tekliflerim sayfasından kontrol edebilirsiniz.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-4 font-semibold text-white" href="/panel/talepler?tab=all">
          Açık talepleri gör
        </Link>
        <Link className="inline-flex min-h-11 items-center px-3 font-semibold text-teal-800 hover:underline" href="/panel/teklifler">
          Tekliflerim
        </Link>
      </div>
    </section>
  );
}
