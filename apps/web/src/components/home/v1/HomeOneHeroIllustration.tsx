"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Play, Pause } from "lucide-react";
import styles from "./HomeOneHeroIllustration.module.css";

const PlanetScene = dynamic(
  () => import("./TalepoSignalPlanet").then((m) => m.TalepoSignalPlanet),
  { ssr: false },
);

export function HomeOneHeroIllustration() {
  const [mode, setMode] = useState<"still" | "loading" | "live" | "failed">("still");
  const playing = mode === "loading" || mode === "live";
  return (
    <div className="relative h-full w-full">
      {mode !== "live" && <div className={`talepo-earth-still ${styles.still}`} aria-hidden>
        <svg className={styles.routes} viewBox="0 0 800 480" fill="none" focusable="false">
          <g stroke="#a5fff0" strokeOpacity=".45" strokeWidth=".9">
            <path d="M381 226Q411 145 494 253 M381 226Q484 111 610 282 M381 226Q360 246 397 302" />
          </g>
          {[[381,226],[494,253],[610,282],[397,302]].map(([x,y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="11" fill="#60f6d0" opacity=".13" />
              <circle r="5.5" stroke="#71e5cb" strokeOpacity=".68" />
              <circle r="3" fill="#9dfae5" />
            </g>
          ))}
        </svg>
      </div>}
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
