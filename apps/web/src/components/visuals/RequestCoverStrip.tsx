/** Konum şeridi. Kullanıcının kapak fotoğrafı yüklenmezse alttaki sinyal görünür. */
import { ConversationCategoryArt } from "@/components/panel/ConversationCategoryArt";
import { PlanetCover } from "@/components/visuals/PlanetCover";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

type Props = {
  title: string;
  coverImageUrl?: string | null;
  categoryName?: string | null;
  categorySlug?: string | null;
  city?: string | null;
  district?: string | null;
  budgetLabel?: string | null;
};

export function RequestCoverStrip({ title, coverImageUrl, categoryName, categorySlug, city, district, budgetLabel }: Props) {
  const accent = planetCoverAccent(categorySlug);
  const cover = resolvePlanetCover({ city: city ?? null, district: district ?? null });
  return (
    <div className="tm-cover" data-testid="request-cover-strip">
      <PlanetCover
        cover={cover}
        accent={accent}
        animated
        eager
        alt={`${title}, ${cover.placeLabel} gece görünümü`}
        className="tm-sky"
      >
        {coverImageUrl && (
          <ConversationCategoryArt key={coverImageUrl} coverImageUrl={coverImageUrl} className="tm-cover-photo" />
        )}
      </PlanetCover>
      <div className="tm-cover-copy">
        {categoryName && <span style={{ color: accent }}>{categoryName.toLocaleUpperCase("tr-TR")}</span>}
        <div>{title}</div>
        {budgetLabel && <small>{budgetLabel}</small>}
      </div>
    </div>
  );
}
