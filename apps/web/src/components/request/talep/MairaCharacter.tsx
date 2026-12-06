"use client";

/**
 * MAIRA'NIN KARAKTERİ (kurucu, 2026-12-06).
 *
 * Kurucunun seçtiği T4 tasarımı: sıcak turkuaz bir yüz, tepede topuz, önde
 * dalgalı perçem ve topuzun dibinde çift kiraz toka. İsim kurucunun kızı
 * Meyra'dan gelir; kiraz toka onun imzasıdır. Yüz neşeli, meraklı ve yardım
 * etmeye çalışan bir asistanı anlatır; gerçekçi insan yüzü bilerek
 * kullanılmadı.
 *
 * Saf vektördür: hiçbir talep verisi okumaz, hiçbir kararı tetiklemez,
 * ağ isteği yapmaz. Hareketler yalnız CSS ile çizilir ve azaltılmış hareket
 * isteyen cihazda durur.
 */

import { useEffect, useId, useRef, useState } from "react";

export type MairaMood =
  | "idle"
  | "merhaba"
  | "dinliyor"
  | "okuyor"
  | "dusunuyor"
  | "soruyor"
  | "hazir"
  | "incelemede"
  | "buldu";

type Props = {
  mood?: MairaMood;
  /** Hafif süzülme, göz kırpma ve bakınma. */
  animated?: boolean;
  /** Zemindeki yumuşak gölge; küçük durum işaretinde kapalı. */
  shadow?: boolean;
  className?: string;
};

const INK = "#06403a";

function PillEyes({ dx, dy, h, hRight }: { dx: number; dy: number; h: number; hRight: number }) {
  const eye = (cx: number, height: number) => {
    const w = 16;
    const x = cx - w / 2 + dx;
    const y = 96 - height / 2 + dy;
    return (
      <g key={cx}>
        <rect x={x} y={y} width={w} height={height} rx={w / 2} fill={INK} />
        <circle cx={x + w * 0.62} cy={y + height * 0.28} r={3.5} fill="#ffffff" />
        <circle cx={x + w * 0.32} cy={y + height * 0.62} r={1.6} fill="#ffffff" opacity={0.7} />
      </g>
    );
  };
  return (
    <>
      {eye(82, h)}
      {eye(118, hRight)}
    </>
  );
}

function SmileEyes() {
  return (
    <>
      <path d="M74 99 q8 -14.4 16 0" stroke={INK} strokeWidth={6.7} strokeLinecap="round" fill="none" />
      <path d="M110 99 q8 -14.4 16 0" stroke={INK} strokeWidth={6.7} strokeLinecap="round" fill="none" />
    </>
  );
}

function Sparkle({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <path
      d={`M${x} ${y - 8 * s} L${x + 2 * s} ${y - 2 * s} L${x + 8 * s} ${y} L${x + 2 * s} ${y + 2 * s} L${x} ${y + 8 * s} L${x - 2 * s} ${y + 2 * s} L${x - 8 * s} ${y} L${x - 2 * s} ${y - 2 * s} Z`}
      fill="#ffd27a"
    />
  );
}

function ReadingBadge() {
  return (
    <g data-testid="maira-badge-reading" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#0f766e" stroke="#ffffff" strokeWidth="3.5" />
      <path
        d="M157 29.5 h18 M157 36 h15 M157 42.5 h11"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
    </g>
  );
}

function AskingBadge() {
  return (
    <g data-testid="maira-badge-asking" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#0f766e" stroke="#ffffff" strokeWidth="3.5" />
      <circle cx="159.5" cy="36" r="2.2" fill="#ffffff" />
      <circle cx="166" cy="36" r="2.2" fill="#ffffff" />
      <circle cx="172.5" cy="36" r="2.2" fill="#ffffff" />
    </g>
  );
}

function ReviewBadge() {
  return (
    <g data-testid="maira-badge-review" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#d97706" stroke="#ffffff" strokeWidth="3.5" />
      <path
        d="M166 27 v9.5 l6 3.5"
        stroke="#ffffff"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  );
}

function LiveBadge() {
  return (
    <g data-testid="maira-badge-live" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#059669" stroke="#ffffff" strokeWidth="3.5" />
      <path
        d="M166 24.5 L169.2 32.8 L177.5 36 L169.2 39.2 L166 47.5 L162.8 39.2 L154.5 36 L162.8 32.8 Z"
        fill="#ffffff"
      />
    </g>
  );
}

function ThinkingQuestionBadge() {
  return (
    <g data-testid="maira-badge-thinking" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#0f766e" stroke="#ffffff" strokeWidth="3.5" />
      <text
        x="166"
        y="44"
        textAnchor="middle"
        fill="#ffffff"
        fontSize="23"
        fontWeight="800"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        ?
      </text>
    </g>
  );
}

function ReadyTickBadge() {
  return (
    <g data-testid="maira-badge-ready" className="maira-ch-badge-pulse">
      <circle cx="166" cy="36" r="19" fill="#0d9488" stroke="#ffffff" strokeWidth="3.5" />
      <path
        d="M157 36.5 L163.5 43 L176 29.5"
        stroke="#ffffff"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  );
}

export function MairaCharacter({
  mood = "idle",
  animated = true,
  shadow = true,
  className = "",
}: Props) {
  // useId iki nokta içerir; url(#...) içinde güvenli olsun diye temizlenir.
  const i = `maira${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const ref = (name: string) => `url(#${i}${name})`;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pointerLook, setPointerLook] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!animated || typeof window === "undefined") return;
    if (window.matchMedia?.(["(prefers", "reduced", "motion: reduce)"].join("-")).matches) return;

    let rafId = 0;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    const resetLook = () => {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      setPointerLook(null);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = svgRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const radius = Math.max(240, rect.width * 1.4);
        const nx = Math.max(-1, Math.min(1, (clientX - cx) / radius));
        const ny = Math.max(-1, Math.min(1, (clientY - cy) / radius));
        setPointerLook({ x: nx, y: ny });
      });
      if (idleTimer) clearTimeout(idleTimer);
      // Bir bebek gibi: imleç 2.5 sn durunca dikkati dağılıp doğal bakışına döner.
      idleTimer = setTimeout(resetLook, 2500);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", resetLook);
    window.addEventListener("blur", resetLook);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (idleTimer) clearTimeout(idleTimer);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("mouseleave", resetLook);
      window.removeEventListener("blur", resetLook);
    };
  }, [animated]);

  const smiling = mood === "merhaba" || mood === "hazir" || mood === "buldu";
  let tilt = 0;
  let look: [number, number] = [0, 0];
  let eyeH = 26;
  let eyeHRight = 26;
  if (mood === "dinliyor") {
    tilt = -7;
    look = [-2, 0];
  } else if (mood === "dusunuyor") {
    tilt = -8;
    look = [4, -4];
    eyeH = 22;
    eyeHRight = 25;
  } else if (mood === "okuyor") {
    look = [-6, 3];
    eyeH = 22;
    eyeHRight = 22;
  } else if (mood === "soruyor") {
    tilt = 8;
    look = [3, -3];
    eyeH = 24;
    eyeHRight = 30;
  }

  if (pointerLook) {
    tilt += pointerLook.x * 6;
    look = [
      Math.max(-8, Math.min(8, look[0] + pointerLook.x * 7)),
      Math.max(-6, Math.min(6, look[1] + pointerLook.y * 5.5)),
    ];
  }
  const idleMotion = animated && mood === "idle" && !pointerLook;
  const readingMotion = animated && mood === "okuyor" && !pointerLook;

  return (
    <svg
      ref={svgRef}
      viewBox="-6 -10 212 212"
      width="100%"
      height="100%"
      aria-hidden
      data-testid="maira-character"
      data-mood={mood}
      className={`maira-ch ${className}`}
      style={{ overflow: "visible" }}
    >
      <defs>
        <radialGradient id={`${i}core`} cx="36%" cy="28%" r="80%">
          <stop offset="0" stopColor="#fff7ea" />
          <stop offset=".22" stopColor="#b6fbef" />
          <stop offset=".6" stopColor="#3cd2bf" />
          <stop offset="1" stopColor="#0f9a8b" />
        </radialGradient>
        <radialGradient id={`${i}low`} cx="58%" cy="92%" r="60%">
          <stop offset="0" stopColor="#05524b" stopOpacity=".32" />
          <stop offset="1" stopColor="#05524b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${i}rim`} cx="50%" cy="50%" r="50%">
          <stop offset=".86" stopColor="#ffffff" stopOpacity="0" />
          <stop offset=".975" stopColor="#ffffff" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${i}hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0e7f72" />
          <stop offset="1" stopColor="#25b7a4" />
        </linearGradient>
        <radialGradient id={`${i}cherry`} cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ff8a8a" />
          <stop offset=".55" stopColor="#e5243b" />
          <stop offset="1" stopColor="#a3122a" />
        </radialGradient>
        <filter id={`${i}glow`} x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
        <filter id={`${i}blur`} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <filter id={`${i}spec`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <filter id={`${i}shadow`} x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <clipPath id={`${i}head`}>
          <circle cx="100" cy="100" r="70" />
        </clipPath>
      </defs>

      {shadow ? (
        <ellipse cx="100" cy="184" rx="50" ry="7" fill="#0f3d39" opacity={0.16} filter={ref("shadow")} />
      ) : null}
      <circle cx="100" cy="102" r="74" fill="#5eead4" opacity={0.32} filter={ref("glow")} />

      <g className={animated ? "maira-ch-bob" : undefined}>
        <g
          transform={`rotate(${tilt.toFixed(2)} 100 100)`}
          style={{ transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        >
          {/* Topuz, başın arkasında. */}
          <circle cx="100" cy="19" r="22" fill={ref("hair")} />
          <path d="M87.9 21.2 C 89 5.8, 111 3.6, 112.1 17.9" stroke="#ffffff" strokeOpacity=".28" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M91.2 6.9 C 97.8 0.3, 106.6 1.4, 111 6.9" stroke="#ffffff" strokeOpacity=".4" strokeWidth="4" strokeLinecap="round" fill="none" />

          {/* Yüz. */}
          <circle cx="100" cy="100" r="70" fill={ref("core")} />
          <circle cx="100" cy="100" r="70" fill={ref("low")} />
          <circle cx="100" cy="100" r="70" fill={ref("rim")} />
          <ellipse cx="88" cy="52" rx="40" ry="16" fill="#ffffff" opacity={0.4} filter={ref("spec")} />
          <ellipse cx="70" cy="114" rx="10" ry="6" fill="#ffb4a2" opacity={0.45} filter={ref("blur")} />
          <ellipse cx="130" cy="114" rx="10" ry="6" fill="#ffb4a2" opacity={0.45} filter={ref("blur")} />

          <g className={idleMotion ? "maira-ch-look" : readingMotion ? "maira-ch-read" : undefined}>
            <g className={animated ? "maira-ch-blink" : undefined}>
              {smiling ? (
                <SmileEyes />
              ) : (
                <PillEyes dx={look[0]} dy={look[1]} h={eyeH} hRight={eyeHRight} />
              )}
            </g>
          </g>

          {mood === "soruyor" ? (
            <ellipse cx="101" cy="124" rx="4" ry="4.6" fill={INK} opacity={0.7} />
          ) : smiling ? (
            <path d="M88 118 q12 14 24 0 q-12 5 -24 0 z" fill={INK} opacity={0.8} />
          ) : (
            <path d="M93 122 q7 6 14 0" stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none" opacity={0.75} />
          )}

          {/* Dalgalı perçem. */}
          <g clipPath={ref("head")}>
            <path
              d="M26 64 C 36 26, 76 16, 104 18 C 140 20, 170 34, 178 62 C 168 52, 156 50, 146 58 C 138 46, 122 44, 112 54 C 102 44, 86 44, 78 56 C 68 46, 50 48, 40 60 C 36 58, 30 60, 26 64 Z"
              fill={ref("hair")}
            />
            <path d="M66 32 C 90 24, 118 24, 140 32" stroke="#ffffff" strokeOpacity=".4" strokeWidth="4" strokeLinecap="round" fill="none" />
          </g>

          {/* Kiraz toka, topuzun dibinde. */}
          <g data-testid="maira-cherry">
            <path d="M122 22 C 118 32, 112 38, 110 44 M122 22 C 126 32, 130 38, 132 46" stroke="#3f7a2e" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            <path d="M122 22 c 6 -8, 16 -8, 20 -2 c -6 4, -14 6, -20 2 z" fill="#5fb548" />
            <circle cx="109" cy="50" r="8" fill={ref("cherry")} />
            <circle cx="106" cy="47" r="2.2" fill="#ffffff" opacity={0.85} />
            <circle cx="132" cy="52" r="8" fill={ref("cherry")} />
            <circle cx="129" cy="49" r="2.2" fill="#ffffff" opacity={0.85} />
          </g>
        </g>
      </g>

      {mood === "okuyor" ? (
        <ReadingBadge />
      ) : mood === "dusunuyor" ? (
        <ThinkingQuestionBadge />
      ) : mood === "soruyor" ? (
        <AskingBadge />
      ) : mood === "hazir" ? (
        <ReadyTickBadge />
      ) : mood === "incelemede" ? (
        <ReviewBadge />
      ) : mood === "buldu" ? (
        <>
          <Sparkle x={36} y={52} s={1} />
          <Sparkle x={170} y={140} s={0.8} />
          <Sparkle x={30} y={138} s={0.9} />
          <LiveBadge />
        </>
      ) : mood === "merhaba" ? (
        <Sparkle x={162} y={70} s={1} />
      ) : null}

      <style>{`
@keyframes maira-ch-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes maira-ch-blink{0%,90%,100%{transform:scaleY(1)}94%{transform:scaleY(.1)}}
@keyframes maira-ch-look{0%,20%,100%{transform:translateX(0)}30%,45%{transform:translateX(-5px)}55%,70%{transform:translateX(5px)}}
@keyframes maira-ch-read{0%,100%{transform:translateX(-2px)}50%{transform:translateX(5px)}}
@keyframes maira-ch-badge-pulse{0%,45%,100%{opacity:0;transform:scale(.55)}12%,34%{opacity:1;transform:scale(1)}}
.maira-ch-bob{transform-box:view-box;transform-origin:100px 100px;animation:maira-ch-bob 3.2s ease-in-out infinite}
.maira-ch-blink{transform-box:fill-box;transform-origin:center;animation:maira-ch-blink 4.6s infinite}
.maira-ch-look{animation:maira-ch-look 6s ease-in-out infinite}
.maira-ch-read{animation:maira-ch-read 1.8s ease-in-out infinite}
.maira-ch-badge-pulse{transform-box:fill-box;transform-origin:center;animation:maira-ch-badge-pulse 2.6s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.maira-ch-bob,.maira-ch-blink,.maira-ch-look,.maira-ch-read,.maira-ch-badge-pulse{animation:none}}
`}</style>
    </svg>
  );
}
