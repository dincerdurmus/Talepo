"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Play, Pause } from "lucide-react";

const PlanetScene = dynamic(
  () => import("./TalepoSignalPlanet").then((m) => m.TalepoSignalPlanet),
  { ssr: false },
);

export function HomeOneHeroIllustration() {
  const [mode, setMode] = useState<"still" | "loading" | "live" | "failed">("still");
  const playing = mode === "loading" || mode === "live";
  return (
    <div className="relative h-full w-full">
      {mode !== "live" && <div className="talepo-earth-still" aria-hidden />}
      {playing && <PlanetScene onStatus={setMode} />}
      {process.env.NEXT_PUBLIC_TALEPO_PLANET_ASSETS && (
        <button type="button" className="talepo-earth-control" aria-pressed={playing}
          onClick={() => setMode(playing ? "still" : "loading")}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {mode === "loading" ? "Yüklemeyi durdur" : mode === "live" ? "Hareketi durdur" :
            mode === "failed" ? "3B açılamadı · Yeniden dene" : "3B dünyayı oynat"}
        </button>
      )}
    </div>
  );
}
