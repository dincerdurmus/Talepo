/**
 * TALEP DETAYINDA ÖRNEK GÖRSELLER (kurucu, 2026-12-13).
 *
 * Alıcının talebine eklediği örnek görselleri gösterir. Görselin baytı
 * `/api/requests/<id>/media/<görsel>` rotasından gelir ve yetkiyi o rota
 * verir; bu bileşen yalnız adresleri dizer. Firmaya açıkça söylenir: bunlar
 * alıcının aklındakine BENZEYEN örneklerdir, aranan ürünün kendisi değil.
 */
import { requestMediaSrc } from "@/lib/request/request-media";

type Props = {
  requestId: string;
  items: Array<{ id: string; isCover: boolean }>;
};

export function RequestMediaGallery({ requestId, items }: Props) {
  if (items.length === 0) return null;
  return (
    <section
      data-testid="request-media-gallery"
      className="mt-5 rounded-[18px] border border-teal-900/[0.08] bg-white px-4 py-4 sm:px-5 sm:py-5"
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#3d5c58]/85">
        Örnek görseller
      </p>
      <p className="mt-1 text-sm text-black/55">
        Alıcının eklediği örnekler. Aradığı ürüne benzer; ürünün kendisi olmayabilir.
      </p>
      <ul className="m-0 mt-3 grid list-none grid-cols-3 gap-2.5 p-0 sm:grid-cols-5">
        {items.map((item, index) => {
          const src = requestMediaSrc(requestId, item.id);
          return (
            <li key={item.id} className="relative aspect-square overflow-hidden rounded-2xl bg-[#eef3f2] ring-1 ring-black/[0.08]">
              <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`Örnek görsel ${index + 1}, büyük aç`} className="absolute inset-0 block">
                {/* eslint-disable-next-line @next/next/no-img-element -- alıcının yüklediği görsel; boyutu bilinmiyor */}
                <img src={src} alt={`Örnek görsel ${index + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </a>
              {item.isCover ? (
                <span className="pointer-events-none absolute bottom-1 left-1 rounded-lg bg-[#0f766e] px-2 py-1 text-[11px] font-semibold text-white">
                  Talep fotosu
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
