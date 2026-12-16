import "@/components/panel/my-requests/my-requests.css";

export default function MyRequestsLoading() {
  return (
    <div className="talepo-my-requests" role="status">
      <span className="sr-only">Talepler yükleniyor</span>
      <div className="talepo-my-requests-banner grid min-h-[8.75rem] content-between pb-6" aria-hidden>
        <div className="h-11 w-44 rounded-xl bg-[#dde7e4]" />
        <div className="h-px bg-[#dde7e4]" />
      </div>
      <div className="grid items-start gap-7 min-[901px]:grid-cols-[3fr_2fr]" aria-hidden>
        <div className="divide-y divide-[#dde7e4] rounded-2xl border border-[#dde7e4] bg-white">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="flex items-center gap-4 p-4">
              <div className="my-request-thumb rounded-xl bg-[#e9f1ee]" />
              <div className="w-1/2">
                <div className="h-4 rounded-full bg-[#e9f1ee]" />
                <div className="mt-3 h-3 w-2/3 rounded-full bg-[#e9f1ee]" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden rounded-2xl border border-[#dde7e4] bg-white p-4 min-[901px]:block">
          <div className="aspect-[4/3] rounded-xl bg-[#e9f1ee]" />
          <div className="mt-6 h-5 w-2/3 rounded-full bg-[#e9f1ee]" />
          <div className="mt-6 h-11 rounded-xl bg-[#e9f1ee]" />
        </div>
      </div>
    </div>
  );
}
