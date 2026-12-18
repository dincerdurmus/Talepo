import { DollarPrice, ProfessionalPrice } from "@/components/pricing/ProfessionalPrice";
import { ProfessionalGuide } from "@/components/panel/ProfessionalGuide";
import Link from "next/link";
import { HomeRequestLink } from "@/components/home/HomeRequestLink";
import { ArrowRight, Check } from "lucide-react";

import {
  getAvailablePlans,
  FEATURE_BOOST_OPTIONS,
  OFFER_CREDIT_PACKS,
} from "@/lib/membership/plans";
import {
  getPublicProductLabel,
} from "@/lib/membership/product-packaging";
import { MAIRA_PACKS } from "@/lib/maira/credits";
import { PLAN_FEATURES } from "@/lib/membership/plan-visuals";

export function HomeOnePlans() {
  const plans = getAvailablePlans();

  return (
    <section
      id="planlar"
      className="relative overflow-hidden bg-[#070c0b] px-5 scroll-mt-14 py-14 text-white sm:px-6 sm:py-20 lg:px-8"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_at_top,rgba(15,118,110,0.18)_0%,transparent_70%)]"
      />
      <div className="relative mx-auto max-w-[76rem]">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-teal-200">
            Planlar
          </p>
          <h2 className="talepo-home1-section-title mt-5 font-semibold">
            Talep oluşturmak ücretsiz.
            <span className="block text-teal-200/65">Ne sıklıkla teklif veriyorsun?</span>
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-balance text-sm leading-6 text-white/80">
            Alırken neye dikkat edeceğinden emin değilsen Maira’ya danış. Fiyatı etkileyen ayrıntıları ve bütçene uygun olabilecek alternatifleri gör. Talebine ne ekleyeceğine sen karar ver.
          </p>
        </div>

        <div className="mx-auto mt-9 grid max-w-4xl gap-5 md:grid-cols-2">
          {plans.map((plan) => {
            const isPro = plan.id === "PROFESSIONAL";
            return (
              <article
                key={plan.id}
                className={`talepo-home1-card-hover flex flex-col rounded-[1.5rem] p-5 sm:p-8 ${
                  isPro
                    ? "bg-gradient-to-b from-[#0f766e]/30 to-white/[0.03] ring-1 ring-teal-400/18"
                    : "bg-white/[0.035] ring-1 ring-white/10"
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
                  {isPro ? "Düzenli teklif verenler" : "Ara sıra teklif verenler"}
                </p>
                <h3 className="mt-4 text-2xl font-semibold tracking-[-0.03em]">
                  {getPublicProductLabel(plan.id)}
                </h3>
                <div className="mt-6">
                  {plan.id === "PROFESSIONAL" ? (
                    <p className="text-[2rem] font-semibold tracking-[-0.04em] leading-none">
                      <ProfessionalPrice />
                      <span className="ml-1 text-base font-normal text-white/70">/ ay</span>
                    </p>
                  ) : (
                    <p className="text-[2rem] font-semibold tracking-[-0.04em] leading-none">Ücretsiz</p>
                  )}
                  <p className="mt-2 text-sm text-white/75">
                    {isPro ? "Yeni işleri takip et ve teklif fiyatını karşılaştır." : "İhtiyacını yaz, gelen teklifleri karşılaştır."}
                  </p>
                </div>
                <ul className="mb-6 mt-5 space-y-2">
                  {PLAN_FEATURES[plan.id].map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2.5 text-sm leading-6 text-white/85"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-300/70" strokeWidth={2.5} />
                      {feature === "Talepler" ? "Açık talepleri incele" : feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.id === "STANDARD" ? "/kayit" : "#profesyonel-rehber"}
                  className={`mt-auto flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition ${
                    isPro
                      ? "bg-white text-[#0f1f1d] hover:bg-[#f4f7f6]"
                      : "bg-white/10 text-white hover:bg-white/14"
                  }`}
                >
                  {plan.id === "STANDARD" ? "Ücretsiz başla" : "Araçları keşfet"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </article>
            );
          })}
        </div>

        <div className="mx-auto mt-6 max-w-4xl">
          <ProfessionalGuide />
          <div className="flex flex-wrap items-center justify-between gap-4 py-6">
            <p className="max-w-md text-sm leading-6 text-white/75">Üyeliğinin kapsamını ve ödeme durumunu giriş yaptıktan sonra plan sayfanda görebilirsin.</p>
            <Link href="/panel/plan" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-teal-200 px-5 text-sm font-semibold text-teal-950 hover:bg-teal-100">
              Planımı incele <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
          <details className="rounded-2xl bg-white/5 ring-1 ring-white/10">
            <summary className="cursor-pointer px-5 py-4 font-medium">Ek hizmetler ve fiyatları</summary>
            <div id="ek-hizmetler" className="scroll-mt-40 space-y-5 border-t border-white/10 p-5 text-sm leading-6 text-white/80">
              <p>Dolar bazlı fiyatlar TCMB döviz satış kuruyla TL’ye çevrilir. Maira, ek teklif ve öne çıkarma paketleri şu an satışa kapalıdır.</p>
              {[
                {
                  title: "Ek Maira kredisi",
                  intro: "İki planda da kullanılabilir. Ek kredi, teklif hakkını artırmaz veya görsel üretimini açmaz.",
                  items: MAIRA_PACKS.map(pack => ({ label: pack.credits.toLocaleString("tr-TR") + " kredi", priceUsd: pack.priceUsd })),
                },
                { title: "Ek teklif hakkı", intro: "Ayda 5 ücretsiz tekliften sonra ek haklar kullanılır. Kullanmadığın haklar sonraki aya devreder. Profesyonel üyelikte teklif sayısı sınırsızdır.", items: Object.values(OFFER_CREDIT_PACKS) },
                { title: "Talebi öne çıkarma", intro: "Alıcı olarak talebinin görünürlüğünü seçtiğin süre boyunca artırır. Teklif geleceğini garanti etmez.", items: Object.values(FEATURE_BOOST_OPTIONS) },
              ].map(({ title, intro, items }) => (
                <div key={title}>
                  <h4 className="font-semibold text-white">{title}</h4>
                  <p>{intro}</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {items.map(item => <li key={item.label} className="rounded-lg bg-white/10 px-3 py-1">{item.label} · {"priceUsd" in item ? <DollarPrice amount={item.priceUsd} /> : "₺" + item.priceTry.toLocaleString("tr-TR")}</li>)}
                  </ul>
                </div>
              ))}
              <div>
                <h4 className="font-semibold text-white">Gizli Envanter</h4>
                <p>Firma çalışma alanında ürünlerini herkese göstermeden taleplerle eşleştirmek için kullanılır. Profesyonel üyeliğe ayrıca eklenir.</p>
              </div>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}

export function HomeOneFooter() {
  const linkClass = "inline-flex min-h-11 items-center rounded-md transition hover:text-teal-900 hover:underline focus-visible:outline-2 focus-visible:outline-teal-700";
  return (
    <footer className="border-t border-teal-900/10 bg-[#f4f7f6] px-5 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto grid max-w-[76rem] grid-cols-2 gap-x-5 gap-y-8 text-sm text-teal-950/75 sm:grid-cols-[1.3fr_1fr_1fr]">
        <div className="col-span-2 sm:col-span-1">
          <Link href="/" aria-label="Talepo ana sayfa" className="inline-flex min-h-11 items-center text-[1.65rem] font-semibold tracking-[-0.06em] text-[#0f1f1d]">
            tale<span className="text-teal-700">po</span>
          </Link>
          <p className="mt-1">Yaz → karşılaştır → seç.</p>
          <HomeRequestLink href="/talep" className={`${linkClass} mt-3 gap-2 font-semibold text-teal-800`}>
            Talep oluştur <ArrowRight aria-hidden className="size-4" />
          </HomeRequestLink>
        </div>
        <nav aria-label="Talepo’yu keşfedin" className="flex flex-col items-start">
          <h2 className="mb-2 font-semibold text-teal-950">Keşfet</h2>
          <a href="#kategoriler" className={linkClass}>Kategoriler</a>
          <a href="#nasil" className={linkClass}>Nasıl çalışır?</a>
          <a href="#planlar" className={linkClass}>Planlar</a>
          <a href="#saticilar" className={linkClass}>Satıcılar</a>
        </nav>
        <nav aria-label="Yasal bilgiler" className="flex flex-col items-start">
          <h2 className="mb-2 font-semibold text-teal-950">Yasal bilgiler</h2>
          <Link href="/kullanim-kosullari" className={linkClass}>Kullanım koşulları</Link>
          <Link href="/gizlilik-politikasi" className={linkClass}>Gizlilik ve KVKK</Link>
        </nav>
      </div>
      <div className="mx-auto mt-8 flex max-w-[76rem] flex-col gap-2 border-t border-teal-950/10 pt-5 text-xs leading-5 text-teal-950/70 lg:flex-row lg:justify-between">
        <p>© 2026 Talepo. Tüm hakları saklıdır.</p>
        <p>Talep kapağı görselleri: NASA Black Marble. Konum verisi: Wikidata, © OpenStreetMap katkıcıları.</p>
      </div>
    </footer>
  );
}
