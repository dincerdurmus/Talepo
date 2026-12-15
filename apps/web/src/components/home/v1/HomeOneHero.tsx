import Link from "next/link";

import { HomeComposer } from "@/components/home/HomeComposer";
import { HomeOneHeroIllustration } from "@/components/home/v1/HomeOneHeroIllustration";

import { ArrowUpRight } from "lucide-react";
import styles from "../HomeComposer.module.css";

export function HomeOneHero() {
  return (
    <>
      <div
        aria-hidden
        className="talepo-home1-hero-canvas pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute inset-0 talepo-home1-grain mix-blend-soft-light opacity-[0.22]" />
        <div className="talepo-home1-hero-horizon absolute inset-x-0 bottom-0 h-px bg-white/[0.06]" />
      </div>

      <section
        className="relative flex min-h-[min(90svh,960px)] flex-col overflow-hidden px-5 pb-24 pt-[clamp(3rem,11svh,8rem)] sm:px-[6%] lg:justify-center lg:py-28"
        aria-label="Talep oluşturma"
      >
        <div className="pointer-events-none absolute inset-0 z-0">
          <HomeOneHeroIllustration />
        </div>

        <HomeComposer>
          <h1 className="talepo-rise talepo-home1-display font-medium text-white max-[480px]:text-[11.5vw]!">
            <span className="block">Bir talep.</span>
            <span className="mt-1 block text-teal-200/95">Binlerce olasılık.</span>
          </h1>
          <p className="talepo-rise talepo-rise-delay-1 mt-5 max-w-xl text-balance text-[16px] leading-6 text-white/80 sm:mt-6 sm:text-[18px] sm:leading-7">
            İhtiyacınızı bir kez yazın. Satıcıların tekliflerini fiyat ve teslim süresine göre karşılaştırın.
          </p>
        </HomeComposer>
        <Link href="/talepler" className={styles.seller}>
          Satıcı mısınız? <strong className="font-medium text-teal-100">Talepleri keşfedin</strong>
          <ArrowUpRight size={17} aria-hidden />
        </Link>
      </section>
    </>
  );
}

export function HomeOneManifesto() {
  return (
    <section
      aria-label="Talep ve teklif adımları"
      className="relative border-y border-teal-900/10 bg-[#f4f7f6] px-5 py-8 sm:px-6 lg:px-8"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
      />
      <div className="mx-auto grid max-w-4xl gap-6 text-center sm:grid-cols-3 sm:gap-8 sm:text-left">
        {[
          { t: "Tek talep", d: "Bir kez yazın." },
          { t: "Birden fazla teklif", d: "Uygun satıcılar size gelsin." },
          { t: "Siz seçin", d: "Karşılaştırın, karar verin." },
        ].map((v) => (
          <div key={v.t}>
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-[#0f1f1d]/85">
              {v.t}
            </p>
            <p className="mt-1 text-[13.5px] leading-6 text-teal-950/50">{v.d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
