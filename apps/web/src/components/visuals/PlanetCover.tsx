/**
 * Talep kapağı: önceden üretilmiş gece görüntüsü + konum işaretleri.
 *
 * Kanca ve durum yok; sunucu ve istemci bileşenlerinden aynı biçimde kullanılır.
 *
 * YALNIZ BANNER OLARAK KULLANILIR (kurucu, 2026-12-06). Kart küçük görselinde
 * sinyal telefonda okunmuyordu; küçük görseller yine kategori fotoğrafıdır.
 * Gezegen, talep detayının ve Sayfam'daki aktif sürecin üstünde, tam genişlikte
 * bir şerit olarak durur.
 *
 * Şeridin en-boy oranı ekrana göre değişir ve görüntüden (4:3) hep geniştir.
 * Görüntü kabın genişliğine oturtulur, dikeyde odak noktası (sinyal ya da
 * noktaların ortası) şeridin ortasına gelecek şekilde kaydırılır; kaydırma
 * kabın kendi genişliğine bağlı olduğu için kapsayıcı sorgu birimi (cqw) ile
 * hesaplanır. İşaret katmanı aynı katmanın içindedir, görüntüyle birebir çakışır.
 */
import type { PlanetCover as PlanetCoverData } from "@/lib/visuals/planet-cover";

type Props = {
  cover: PlanetCoverData;
  accent: string;
  /** Sinyal halkası nabız atar (azaltılmış hareket tercihinde durur). */
  animated?: boolean;
  className?: string;
  alt?: string;
};

function idFor(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `pc${(h >>> 0).toString(36)}`;
}

/** Görüntü genişliği 800 birim; telefonda şerit ~340 px olduğundan işaretler bu ölçekle okunur kalır. */
const U = 3.2;

export function PlanetCover({ cover, accent, animated = false, className = "", alt }: Props) {
  /* Konumu çağıran verir; kökte sabit "relative" kalırsa Tailwind'in sırasında "absolute"u ezer
     (2026-12-06, canlıda kapak yüksekliği 0 oldu). Konum sınıfı yoksa varsayılan "relative". */
  const hasPosition = /(^|\s)(absolute|relative|fixed|sticky)(\s|$)/.test(className);
  const W = cover.width;
  const H = cover.height;
  const ratio = H / W; // 0.75
  const fy = Math.min(Math.max(cover.focus.y, 0), 1);
  const sx = (p: { x: number }) => p.x * W;
  const sy = (p: { y: number }) => p.y * H;
  const signal = cover.signal;
  const id = idFor(`${cover.src}|${accent}|${animated}`);
  const layerHeight = `${(ratio * 100).toFixed(2)}cqw`;
  /* Odak şeridin ortasında; görüntünün dışına taşmaz: üst kenar [kap - görüntü, 0] aralığında. */
  const layerTop = `clamp(calc(100% - ${layerHeight}), calc(50% - ${(fy * ratio * 100).toFixed(2)}cqw), 0px)`;

  return (
    <div
      className={`${hasPosition ? "" : "relative "}overflow-hidden bg-[#02060a] ${className}`}
      style={{ containerType: "inline-size" }}
      data-testid="planet-cover"
      data-cover-kind={cover.kind}
    >
      <div className="absolute inset-x-0" style={{ top: layerTop, height: layerHeight }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- önceden boyutlanmış sabit webp; optimizasyon zinciri gerekmez */}
        <img
          src={cover.src}
          alt={alt ?? `${cover.placeLabel} gece görünümü`}
          width={W}
          height={H}
          loading="eager" /* şerit sayfanın üstünde; tembel yükleme ilk görünüşte kara kutu bırakıyordu */
          decoding="async"
          className="absolute inset-0 h-full w-full"
        />
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
        >
          <defs>
            <filter id={`${id}g`} x="-300%" y="-300%" width="700%" height="700%">
              <feGaussianBlur stdDeviation={2.6 * U} />
            </filter>
          </defs>
          {cover.points.map((p, i) => (
            <g key={i}>
              <circle cx={sx(p)} cy={sy(p)} r={(p.label ? 2.6 : 1.7) * U} fill={accent} fillOpacity={0.55} />
              <circle cx={sx(p)} cy={sy(p)} r={(p.label ? 1.4 : 0.8) * U} fill="#ffffff" />
              {p.label ? (
                <text
                  x={sx(p) + 6 * U}
                  y={sy(p) - 5 * U}
                  fontFamily="var(--font-geist-mono), ui-monospace, monospace"
                  fontSize={7 * U}
                  letterSpacing={1}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeOpacity={0.5}
                  strokeWidth={2 * U}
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
                rx={15 * U}
                ry={4.6 * U}
                fill="none"
                stroke={accent}
                strokeWidth={0.9 * U}
                opacity={animated ? undefined : 0.6}
                className={animated ? "planet-pulse" : undefined}
              />
              <circle cx={sx(signal)} cy={sy(signal)} r={6 * U} fill={accent} fillOpacity={0.85} filter={`url(#${id}g)`} />
              <circle cx={sx(signal)} cy={sy(signal)} r={2.2 * U} fill="#ffffff" />
            </g>
          ) : null}
        </svg>
      </div>
      <span className="absolute bottom-3 left-3.5 flex flex-col gap-0.5 font-mono text-[10px] leading-tight tracking-[0.12em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
        <span style={{ color: accent }}>{cover.placeLabel}</span>
        {cover.coordLabel ? <span className="text-[#d6e6e2]">{cover.coordLabel}</span> : null}
      </span>
    </div>
  );
}
