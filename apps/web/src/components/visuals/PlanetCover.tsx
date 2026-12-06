/**
 * Talep kapağı: önceden üretilmiş gece görüntüsü + konum işaretleri.
 *
 * Kanca ve durum yok; sunucu ve istemci bileşenlerinden aynı biçimde kullanılır.
 *
 * Küçük kare görselde kullanılmaz (kurucu, 2026-12-06): 96 px karede sinyal
 * okunmuyordu. Gezegen tam genişlik şerit (talep detayı, Sayfam) ya da Keşfet
 * ızgarasındaki büyük kart görseli (4:3, "Keşfet akışı" tasarımı) olarak durur.
 *
 * Şeridin en-boy oranı ekrana göre değişir ve görüntüden (4:3) hep geniştir.
 * Görüntü kabın genişliğine oturtulur, dikeyde odak noktası (sinyal ya da
 * noktaların ortası) şeridin ortasına gelecek şekilde kaydırılır; kaydırma
 * kabın kendi genişliğine bağlı olduğu için kapsayıcı sorgu birimi (cqw) ile
 * hesaplanır. İşaret katmanı aynı katmanın içindedir, görüntüyle birebir çakışır.
 */
import type { ReactNode } from "react";

import type { PlanetCover as PlanetCoverData } from "@/lib/visuals/planet-cover";

type Props = {
  cover: PlanetCoverData;
  accent: string;
  /** Sinyal halkası nabız atar (azaltılmış hareket tercihinde durur). */
  animated?: boolean;
  /**
   * İlçe adı ve koordinat sinyalin yanında, ışın çizgisiyle yazılır (Keşfet kartı).
   * Kapalıyken sol altta durur (şerit).
   */
  labelAtSignal?: boolean;
  /** Sayfanın üstündeki şerit hemen yüklenir; ızgaradaki kartlar tembel yüklenir. */
  eager?: boolean;
  /** Görselin üstüne binen içerik (kartta başlık ve bütçe). */
  children?: ReactNode;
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

export function PlanetCover({
  cover,
  accent,
  animated = false,
  labelAtSignal = false,
  eager = false,
  className = "",
  alt,
  children,
}: Props) {
  /* Konumu çağıran verir; kökte sabit "relative" kalırsa Tailwind'in sırasında "absolute"u ezer
     (2026-12-06, canlıda kapak yüksekliği 0 oldu). Konum sınıfı yoksa varsayılan "relative". */
  const hasPosition = /(^|\s)(absolute|relative|fixed|sticky)(\s|$)/.test(className);
  const W = cover.width;
  const H = cover.height;
  const ratio = H / W; // 0.75
  const fy = Math.min(Math.max(cover.focus.y, 0), 1);
  /* Bir ondalık yeter; tam kayan nokta Türkiye kartında 81 nokta için HTML'i boşuna şişiriyordu. */
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const sx = (p: { x: number }) => r1(p.x * W);
  const sy = (p: { y: number }) => r1(p.y * H);
  const signal = cover.signal;
  const id = idFor(`${cover.src}|${accent}|${animated}|${labelAtSignal}`);
  /* Işın ve etiket: sinyal görselin sağ üçte birindeyse etiket sola yazılır. */
  const beam = 36 * U;
  const labelLeft = signal ? signal.x > 0.66 : false;
  const showSignalLabel = Boolean(labelAtSignal && signal);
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
          loading={eager ? "eager" : "lazy"}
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
              <feGaussianBlur stdDeviation={r1(2.6 * U)} />
            </filter>
          </defs>
          {cover.points.map((p, i) => (
            <g key={i}>
              <circle cx={sx(p)} cy={sy(p)} r={r1((p.label ? 2.6 : 1.7) * U)} fill={accent} fillOpacity={0.55} />
              <circle cx={sx(p)} cy={sy(p)} r={r1((p.label ? 1.4 : 0.8) * U)} fill="#ffffff" />
              {p.label ? (
                <text
                  x={r1(sx(p) + 6 * U)}
                  y={r1(sy(p) - 5 * U)}
                  fontFamily="var(--font-geist-mono), ui-monospace, monospace"
                  fontSize={r1(7 * U)}
                  letterSpacing={1}
                  fill="#ffffff"
                  stroke="#000000"
                  strokeOpacity={0.5}
                  strokeWidth={r1(2 * U)}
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
                rx={r1(15 * U)}
                ry={r1(4.6 * U)}
                fill="none"
                stroke={accent}
                strokeWidth={r1(0.9 * U)}
                opacity={animated ? undefined : 0.6}
                className={animated ? "planet-pulse" : undefined}
              />
              <circle cx={sx(signal)} cy={sy(signal)} r={r1(6 * U)} fill={accent} fillOpacity={0.85} filter={`url(#${id}g)`} />
              <circle cx={sx(signal)} cy={sy(signal)} r={r1(2.2 * U)} fill="#ffffff" />
              {showSignalLabel ? (
                <>
                  <defs>
                    <linearGradient id={`${id}b`} x1="0" y1="1" x2="0" y2="0">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="100%" stopColor={accent} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <rect x={r1(sx(signal) - 0.25 * U)} y={r1(sy(signal) - beam)} width={r1(0.5 * U)} height={beam} fill={`url(#${id}b)`} />
                  <text
                    textAnchor={labelLeft ? "end" : "start"}
                    x={r1(sx(signal) + (labelLeft ? -3 : 3) * U)}
                    y={r1(sy(signal) - beam + 3 * U)}
                    fontFamily="var(--font-geist-mono), ui-monospace, monospace"
                    fontSize={r1(8 * U)}
                    fontWeight={500}
                    letterSpacing={U}
                    fill="#ffffff"
                    stroke="#000000"
                    strokeOpacity={0.45}
                    strokeWidth={r1(1.6 * U)}
                    paintOrder="stroke"
                  >
                    {cover.placeLabel}
                  </text>
                  {cover.coordLabel ? (
                    <text
                      textAnchor={labelLeft ? "end" : "start"}
                      x={r1(sx(signal) + (labelLeft ? -3 : 3) * U)}
                      y={r1(sy(signal) - beam + 12.5 * U)}
                      fontFamily="var(--font-geist-mono), ui-monospace, monospace"
                      fontSize={r1(7 * U)}
                      letterSpacing={r1(0.5 * U)}
                      fill="#d6e6e2"
                      stroke="#000000"
                      strokeOpacity={0.45}
                      strokeWidth={r1(1.6 * U)}
                      paintOrder="stroke"
                    >
                      {cover.coordLabel}
                    </text>
                  ) : null}
                </>
              ) : null}
            </g>
          ) : null}
        </svg>
      </div>
      {showSignalLabel ? null : (
        <span
          className={`absolute bottom-3 flex flex-col gap-0.5 font-mono text-[10px] leading-tight tracking-[0.12em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)] ${
            labelAtSignal ? "right-3.5 items-end" : "left-3.5"
          }`}
        >
          <span style={{ color: accent }}>{cover.placeLabel}</span>
          {cover.coordLabel ? <span className="text-[#d6e6e2]">{cover.coordLabel}</span> : null}
        </span>
      )}
      {children}
    </div>
  );
}
