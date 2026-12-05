/**
 * Talep kapağı: önceden üretilmiş gece görüntüsü + konum işaretleri.
 *
 * Kanca ve durum yok; sunucu ve istemci bileşenlerinden aynı biçimde kullanılır.
 * Kırpma, kabın en-boy oranına göre odak noktası (sinyal ya da noktaların
 * ortası) çevresinde yapılır; SVG katmanı aynı pencereyi kullandığı için
 * işaretler görüntüyle birebir çakışır.
 */
import type { PlanetCover as PlanetCoverData } from "@/lib/visuals/planet-cover";

type Props = {
  cover: PlanetCoverData;
  accent: string;
  /**
   * Kabın genişlik / yükseklik oranı (kart 4/3, küçük boy 1). Oran bilinmiyorsa "fill":
   * görüntü ortadan kırpılır ve işaretler aynı kırpmayı izler (sohbet arka planı gibi
   * boyu satıra göre değişen kaplar).
   */
  aspect: number | "fill";
  /** Küçük boyda etiket ve ışın çizilmez. */
  compact?: boolean;
  /** Talep sayfasındaki büyük kapakta halkalar atar. */
  animated?: boolean;
  className?: string;
  alt?: string;
};

function windowFor(cover: PlanetCoverData, aspect: number | "fill") {
  const { width: W, height: H } = cover;
  if (aspect === "fill") return { x: 0, y: 0, w: W, h: H, posX: 50, posY: 50 };
  if (aspect >= W / H) {
    const h = W / aspect;
    const y = Math.min(Math.max(cover.focus.y * H - h / 2, 0), H - h);
    return { x: 0, y, w: W, h, posX: 50, posY: H - h > 0 ? (y / (H - h)) * 100 : 50 };
  }
  const w = H * aspect;
  const x = Math.min(Math.max(cover.focus.x * W - w / 2, 0), W - w);
  return { x, y: 0, w, h: H, posX: W - w > 0 ? (x / (W - w)) * 100 : 50, posY: 50 };
}

function idFor(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `pc${(h >>> 0).toString(36)}`;
}

export function PlanetCover({ cover, accent, aspect, compact = false, animated = false, className = "", alt }: Props) {
  /* Konumu çağıran verir. Kökte sabit "relative" kalırsa Tailwind'in sırasında "absolute"u ezer ve kart
     yüksekliği 0 olur (2026-12-06, canlıda kartlar boş göründü). Konum sınıfı yoksa varsayılan "relative". */
  const hasPosition = /(^|\s)(absolute|relative|fixed|sticky)(\s|$)/.test(className);
  const win = windowFor(cover, aspect);
  const u = win.w / 300; // işaret ölçeği
  const sx = (p: { x: number }) => p.x * cover.width;
  const sy = (p: { y: number }) => p.y * cover.height;
  const signal = cover.signal;
  const id = idFor(`${cover.src}|${aspect}|${accent}|${compact}`);
  const beam = signal && !compact ? Math.min(40 * u, sy(signal) - win.y - 70 * u) : 0;

  return (
    <div className={`${hasPosition ? "" : "relative "}overflow-hidden bg-[#02060a] ${className}`} data-testid="planet-cover" data-cover-kind={cover.kind}>
      {/* eslint-disable-next-line @next/next/no-img-element -- önceden boyutlanmış sabit webp; optimizasyon zinciri gerekmez */}
      <img
        src={cover.src}
        alt={alt ?? `${cover.placeLabel} gece görünümü`}
        width={cover.width}
        height={cover.height}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: `${win.posX}% ${win.posY}%` }}
      />
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`${win.x} ${win.y} ${win.w} ${win.h}`}
        preserveAspectRatio={aspect === "fill" ? "xMidYMid slice" : "none"}
      >
        <defs>
          <filter id={`${id}g`} x="-300%" y="-300%" width="700%" height="700%">
            <feGaussianBlur stdDeviation={2.6 * u} />
          </filter>
          <linearGradient id={`${id}b`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        {cover.points.map((p, i) => (
          <g key={i}>
            <circle cx={sx(p)} cy={sy(p)} r={(p.label ? 2.6 : 1.7) * u} fill={accent} fillOpacity={0.55} />
            <circle cx={sx(p)} cy={sy(p)} r={(p.label ? 1.4 : 0.8) * u} fill="#ffffff" />
            {p.label && !compact ? (
              <text
                x={sx(p) + 6 * u}
                y={sy(p) - 5 * u}
                fontFamily="var(--font-geist-mono), ui-monospace, monospace"
                fontSize={8.5 * u}
                letterSpacing={1}
                fill="#ffffff"
                stroke="#000000"
                strokeOpacity={0.5}
                strokeWidth={2 * u}
                paintOrder="stroke"
              >
                {p.label}
              </text>
            ) : null}
          </g>
        ))}
        {signal ? (
          <g>
            <ellipse
              cx={sx(signal)}
              cy={sy(signal)}
              rx={15 * u}
              ry={4.6 * u}
              fill="none"
              stroke={accent}
              strokeWidth={Math.max(0.9 * u, 0.8)}
              opacity={animated ? undefined : 0.6}
              className={animated ? "planet-pulse" : undefined}
            />
            {beam > 8 * u ? (
              <rect x={sx(signal) - 0.6 * u} y={sy(signal) - beam} width={1.2 * u} height={beam} fill={`url(#${id}b)`} />
            ) : null}
            <circle cx={sx(signal)} cy={sy(signal)} r={6 * u} fill={accent} fillOpacity={0.85} filter={`url(#${id}g)`} />
            <circle cx={sx(signal)} cy={sy(signal)} r={2.2 * u} fill="#ffffff" />
          </g>
        ) : null}
      </svg>
      {!compact ? (
        <span className="absolute bottom-3 left-3.5 flex flex-col gap-0.5 font-mono text-[10px] leading-tight tracking-[0.12em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
          <span style={{ color: accent }}>{cover.placeLabel}</span>
          {cover.coordLabel ? <span className="text-[#d6e6e2]">{cover.coordLabel}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
