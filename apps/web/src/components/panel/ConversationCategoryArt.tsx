"use client";

import { useState } from "react";

import { PlanetCover } from "@/components/visuals/PlanetCover";
import { resolveRequestCardMedia } from "@/lib/panel/request-card-media";
import { planetCoverAccent, resolvePlanetCover } from "@/lib/visuals/planet-cover";

export function ConversationCategoryArt({
  coverImageUrl,
  categorySlug,
  className = "talepo-conversation-art",
  location,
}: {
  coverImageUrl?: string | null;
  categorySlug?: string | null;
  className?: string;
  /** Verilirse gerçek kapak yokken kategori fotoğrafı yerine konumun gece görünümü. */
  location?: { city?: string | null; district?: string | null };
}) {
  const media = resolveRequestCardMedia({ coverImageUrl, categorySlug });
  const src = media.kind === "icon" ? null : media.src;
  const [failed, setFailed] = useState(false);

  if (location && (media.kind !== "cover" || failed)) {
    return (
      <span className={className} aria-hidden style={{ position: "relative", overflow: "hidden" }}>
        <PlanetCover
          cover={resolvePlanetCover(location)}
          accent={planetCoverAccent(categorySlug)}
          aspect={1}
          compact
          className="absolute inset-0"
          alt=""
        />
      </span>
    );
  }

  if (!src || failed) return null;

  return (
    <span className={className} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" onError={() => setFailed(true)} />
    </span>
  );
}
