"use client";

/**
 * MAIRA'NIN YÜZÜ — /talep AKIŞINDAKİ TEK GÖRÜNÜM (kurucu, 2026-09-25).
 *
 * Yüz, lisanslı GetLayers Contour modelidir ve beyaz zeminde teal tonlarıyla
 * çizilir. Prototipteki çizgi yüz yalnız yer tutucuydu, buraya kopyalanmadı.
 *
 * AKIŞ YÜZE BAĞLI DEĞİLDİR. Sahne dynamic import ile ve `ssr: false` ile
 * bağlanır; WebGL yoksa, azaltılmış hareket isteniyorsa ya da model adresi
 * tanımlı değilse hiç kurulmaz ve aşağıdaki ışık alanı görünür. Katman
 * dekoratiftir: hiçbir talep verisi okumaz, hiçbir cevabı tetiklemez.
 */

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";

import { EASE_REVEAL, REVEAL_MS } from "@/lib/motion/talep-motion";

import { MairaCharacter, type MairaMood } from "./MairaCharacter";

const MairaContourScene = dynamic(
  () => import("../maira/MairaContourScene").then((m) => m.MairaContourScene),
  { ssr: false },
);

type Props = {
  /** Kenar uzunluğu (px). Başlangıçta büyük, durum satırında küçük. */
  size: number;
  /** Dekoratif "düşünüyor" nabzı — davranış taşımaz. */
  thinking?: boolean;
  /**
   * Lisanslı sahne yalnız yüzün OKUNABİLDİĞİ boyutta kurulur.
   *
   * Ölçüldü (tarayıcıda, 2026-09-25): 38px'lik durum işaretinde kontur
   * modeli bir lekeye dönüşüyor ve kaliteyi düşürüyor. Küçük işaret temiz
   * kontur halkalarıyla çizilir; sahne büyük yüzde açılır. Aynı kimlik, iki
   * ölçek — ikinci bir görsel dil değil.
   */
  scene?: boolean;
  /**
   * DEKORATİF IŞIK NABZI. Okuma anında her vurgu açıldığında artan sayaç;
   * yüz o anda bir kez parlar. Sahne kuruluysa shader'ın kendi `iClickT`
   * dalgası sürülür, kurulu değilse (38px'lik durum işareti) yer tutucu ışık
   * alanı parlar — iki ölçekte de aynı an görünür. Hiçbir karar taşımaz.
   */
  pulseToken?: number;
  /** Karakterin ifadesi; verilmezse `thinking` okuyor, değilse bekliyor. */
  mood?: MairaMood;
  className?: string;
};

export function MairaFace({
  size,
  thinking = false,
  scene = true,
  pulseToken = 0,
  mood,
  className = "",
}: Props) {
  /**
   * Yer tutucu karakter sahne çizmeye başlayınca SÖNER; iki yüz üst üste
   * durmaz. Sahne hiç kurulmazsa karakter görünür kalır, akış yüze bağımlı
   * değildir.
   */
  const [sceneReady, setSceneReady] = useState(false);
  const handleReady = useCallback((ready: boolean) => setSceneReady(ready), []);

  /**
   * YÜZ İLK EKRANDA GÖRÜNÜR (kurucu, 2026-09-26).
   *
   * ÖLÇÜLEN KUSUR. Telefonda başlangıç karesinde yüz yerine halka yer tutucusu
   * duruyordu; ilk çizim ortalama 1435 ms sürüyordu (ısınmış sunucu, 3 koşum:
   * 1836 / 1214 / 1256 ms). Sebep tembel yükleme değil, SERİ yükleme zinciriydi:
   * hydration → `MairaContourScene` parçası (≈500 ms) → parçanın İÇİNDEN
   * `contour-scene` (three.js) içe aktarımı → model indirmesi → ilk kare.
   * İkinci halka birincisi bitmeden hiç başlamıyordu.
   *
   * ÇÖZÜM: ağır parça, yüz DOM'a girdiği anda paralel olarak ısıtılır. Karar
   * değişmez — sahne yine yalnız `MairaContourScene` kendi yetenek kapılarını
   * (WebGL2, reduced-motion, model adresi) geçerse kurulur; burada yalnız
   * indirme erkene alınır. Model adresi bu dosyada OKUNMAZ; tek yetkili
   * hâlâ sahne bileşenidir.
   */
  useEffect(() => {
    if (!scene) return;
    void import("../maira/MairaContourScene");
    void import("@/lib/maira/contour-scene");
  }, [scene]);

  return (
    <span
      aria-hidden
      data-testid="maira-face"
      className={`relative block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {/*
        IŞIK ALANI = FALLBACK. Sahne kurulduğunda üstüne biner, kurulmadığında
        Maira'nın varlığını tek başına taşır.
      */}
      <span
        className={`absolute inset-[8%] rounded-full ${thinking ? "animate-pulse" : ""}`}
        style={{
          background:
            "radial-gradient(circle at 50% 46%, rgba(94,234,212,0.42), rgba(94,234,212,0.10) 58%, transparent 72%)",
          filter: "blur(6px)",
        }}
      />
      {/*
        YER TUTUCU ARTIK MAIRA'NIN KENDİSİ (kurucu, 2026-12-06). Eski iç içe
        kontur halkalarının yerinde kurucunun seçtiği karakter (T4: topuz,
        dalgalı perçem, kiraz toka) duruyor. Canlıda sahne kurulmadığı için
        (model adresi tanımlı değil, ölçüldü 2026-12-06) kullanıcının gördüğü
        yüz budur. Sahne bir gün kurulursa aynı çapraz geçişle söner.
      */}
      <span
        className="absolute inset-0"
        style={{
          opacity: sceneReady ? 0 : 1,
          transition: `opacity ${REVEAL_MS}ms ${EASE_REVEAL}`,
        }}
      >
        <MairaCharacter
          mood={mood ?? (thinking ? "okuyor" : "idle")}
          animated
          shadow={size >= 96}
          className="h-full w-full"
        />
      </span>
      {/*
        NABIZ SAHNESİZ DE GÖRÜNÜR. Küçük durum işaretinde WebGL sahnesi hiç
        kurulmaz; nabız yalnız sahneye bağlansaydı okuma anında yüz hiç
        parlamazdı. Katman `key` ile yeniden kurulur, bir kez söner ve biter.
      */}
      {pulseToken > 0 ? (
        <span
          key={pulseToken}
          data-testid="maira-face-pulse"
          className="absolute inset-0 rounded-full"
          style={{
            background:
              "radial-gradient(circle at 50% 46%, rgba(94,234,212,0.55), transparent 68%)",
            animation: "maira-face-pulse 900ms cubic-bezier(0.16,1,0.3,1) both",
          }}
        />
      ) : null}
      <style>{`@keyframes maira-face-pulse{from{opacity:0.9;transform:scale(0.9)}to{opacity:0;transform:scale(1.25)}}`}</style>
      {scene ? (
        <MairaContourScene
          appearance="light"
          framing="portrait"
          thinking={thinking}
          pulseToken={pulseToken}
          onReady={handleReady}
        />
      ) : null}
    </span>
  );
}
