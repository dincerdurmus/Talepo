"use client";

import { useState } from "react";

import { PlanetCover } from "@/components/visuals/PlanetCover";
import { TURKEY_COORDINATES } from "@/lib/geo/district-coordinates";
import { primaryRequestCoverImageUrl } from "@/lib/panel/request-cover-image";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

type Props = {
  city?: string | null;
  district?: string | null;
  categorySlug?: string | null;
  title?: string | null;
  coverImageUrl?: string | null;
  thumb?: boolean;
  eager?: boolean;
  animated?: boolean;
  labelAtSignal?: boolean;
  className?: string;
};

// Sadece kayıtlı il/ilçe merkezi gösterilir. Çoklu seçimde ortak bir nokta yok.
const provinceCenters = new Map(
  Object.entries(TURKEY_COORDINATES).map(([name, { center }]) => [name.toLocaleUpperCase("tr-TR"), center]),
);

function geoFor(city: Props["city"], district: Props["district"]) {
  const geo = resolvePlanetCover({ city, district });
  if (geo.kind !== "il") return geo;
  const placeLabel = geo.placeLabel.split(" · ")[0]!;
  const center = provinceCenters.get(placeLabel);
  if (!center) return geo;
  return { ...geo, placeLabel, coordLabel: `${center[0].toFixed(2)}°K ${center[1].toFixed(2)}°D` };
}

/** Sayfam ve Keşfet. Çerçeve boyutunu ve köşe yarıçapını kart belirler. */
export function RequestGeoCover({
  city, district, categorySlug, coverImageUrl, title, thumb = false,
  animated = false, eager = false, labelAtSignal = true, className = "",
}: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = coverImageUrl?.startsWith("blob:") ? coverImageUrl : primaryRequestCoverImageUrl(coverImageUrl);
  const photo = src && src !== failed ? src : null;
  const geo = geoFor(city, district);
  const accent = planetCoverAccent(categorySlug);
  const signal = geo.signal;
  const Frame = thumb ? "span" : "div";

  return (
    <Frame
      className={`relative block h-full w-full overflow-hidden bg-[#02060a] ${className}`}
      style={{ containerType: "inline-size" }}
      data-testid={photo ? "request-cover-photo" : "request-cover-signal"}
      data-cover-kind={geo.kind}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- alıcının yerel önizlemesi veya yetki denetimli kapak
        <img
          key={photo}
          src={photo}
          alt={title || "Talep fotoğrafı"}
          className="absolute inset-0 h-full w-full object-cover"
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer"
          ref={(image) => {
            // Hata, sunucudan gelen görsele React bağlanmadan önce oluşmuş olabilir.
            if (image?.complete && image.naturalWidth === 0) setFailed(photo);
          }}
          onError={() => setFailed(photo)}
        />
      ) : thumb ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- hazır WebP ile işaretler aynı 4:3 düzlemdedir */}
          <img
            src={geo.src}
            alt=""
            className="absolute inset-0 h-full w-full"
            loading={eager ? "eager" : "lazy"}
            decoding="async"
          />
          {signal ? (
            <span
              aria-hidden
              className="absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
              style={{
                left: `${100 * signal.x}%`, top: `${100 * signal.y}%`,
                boxShadow: `0 0 4px 2px ${accent}, 0 0 10px 3px ${accent}`,
              }}
            >
              <span className="geo-thumb-ring absolute -inset-x-[6px] -inset-y-px rounded-full border" style={{ borderColor: accent }} />
            </span>
          ) : geo.points.length > 0 ? (
            <svg aria-hidden viewBox="0 0 100 75" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" fill={accent}>
              {geo.points.map(({ x, y }, i) => <circle key={i} cx={100 * x} cy={75 * y} r={0.65} />)}
            </svg>
          ) : null}
        </>
      ) : (
        <PlanetCover cover={geo} className="absolute inset-0" labelAtSignal={labelAtSignal} animated={animated} eager={eager} accent={accent} />
      )}
      {photo || thumb ? (
        <span
          data-testid="request-geo-stamp"
          className={`pointer-events-none absolute inset-0 flex flex-col items-start font-mono text-white [text-shadow:0_1px_3px_#020e15cc] ${
            thumb
              ? "gap-[3px] p-[clamp(5px,6cqw,10px)] text-[clamp(9px,9cqw,11.7px)] leading-[1.2] tracking-[.045em]"
              : "justify-end gap-1 p-[clamp(14px,5cqw,20px)] text-[clamp(12px,4cqw,14px)] leading-[1.35] tracking-[.115em]"
          }`}
          style={{
            background: thumb
              ? "linear-gradient(#061214ed,#081316b5 36%,transparent 66%)"
              : "linear-gradient(0deg,#071012db,#02090f91 15%,transparent 40%)",
          }}
        >
          <span className="max-w-full whitespace-nowrap" style={thumb && geo.placeLabel.length > 13 ? { fontSize: `min(11px, ${130 / geo.placeLabel.length}cqw)` } : undefined}>
            {geo.placeLabel}
          </span>
          {geo.coordLabel ? (
            <span className={`whitespace-nowrap tracking-normal text-[#f3fffe] ${thumb ? "text-[min(11.2px,9cqw)]" : "text-[clamp(11px,3.6cqw,13px)]"}`}>
              {geo.coordLabel}
            </span>
          ) : null}
        </span>
      ) : null}
    </Frame>
  );
}
