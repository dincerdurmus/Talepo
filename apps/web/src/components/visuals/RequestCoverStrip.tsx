/**
 * Sohbetin içindeki konum şeridi (kurucu onayı, 2026-12-06, "Diğer yüzeyler" tasarımı).
 *
 * Başlığın altında tam genişlik gece görüntüsü: solda kategori ve ilçe, talep adı ve bütçe;
 * sinyal görüntünün ortasında, yanında ilçe adı ve koordinat. Sohbet listesi yazı olarak kalır, orada görsel küçük
 * kalırdı. Sunucuda çizilir; istemci paketine gezegen verisi girmez.
 */
import { PlanetCover } from "@/components/visuals/PlanetCover";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

type Props = {
  title: string;
  categoryName?: string | null;
  categorySlug?: string | null;
  city?: string | null;
  district?: string | null;
  budgetLabel?: string | null;
};

export function RequestCoverStrip({ title, categoryName, categorySlug, city, district, budgetLabel }: Props) {
  const accent = planetCoverAccent(categorySlug);
  const cover = resolvePlanetCover({ city: city ?? null, district: district ?? null });
  const kicker = [categoryName, cover.placeLabel].filter(Boolean).join(" · ").toLocaleUpperCase("tr-TR");

  return (
    <PlanetCover
      cover={cover}
      accent={accent}
      labelAtSignal
      eager
      alt={`${title}, ${cover.placeLabel} gece görünümü`}
      className="relative h-[7.5rem] w-full rounded-2xl ring-1 ring-black/[0.06] sm:h-[9.5rem]"
    >
      <span
        aria-hidden
        className="absolute inset-0 bg-[linear-gradient(90deg,rgba(2,6,10,0.8)_0%,rgba(2,6,10,0.2)_55%,rgba(2,6,10,0)_100%)]"
      />
      <span className="relative flex max-w-[62%] flex-col gap-1.5 px-5 py-4" data-testid="request-cover-strip">
        <span className="font-mono text-[10px] font-medium tracking-[0.16em]" style={{ color: accent }}>
          {kicker}
        </span>
        <span className="line-clamp-2 text-[19px] font-semibold leading-[1.1] tracking-[-0.035em] text-white sm:text-[21px]">
          {title}
        </span>
        {budgetLabel ? (
          <span className="font-mono text-[11px] tracking-[0.06em] text-[#c9d8d4]">{budgetLabel.toLocaleUpperCase("tr-TR")}</span>
        ) : null}
      </span>
    </PlanetCover>
  );
}
