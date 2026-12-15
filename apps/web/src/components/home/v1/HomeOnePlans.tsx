import { ProfessionalGuide } from "@/components/panel/ProfessionalGuide";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import {
  getAvailablePlans,
  FEATURE_BOOST_OPTIONS,
  OFFER_CREDIT_PACKS,
} from "@/lib/membership/plans";
import {
  getPublicProductLabel,
} from "@/lib/membership/product-packaging";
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
                  {plan.priceTry ? (
                    <p className="text-[2rem] font-semibold tracking-[-0.04em] leading-none">
                      ₺{plan.priceTry.toLocaleString("tr-TR")}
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
              <p>Bu seçenekler ayrı ücretlendirilir. Teklif ve öne çıkarma paketleri şu an satışa kapalıdır.</p>
              {[
                { title: "Ek teklif hakkı", intro: "Aylık teklif hakkı biten Bireysel üyeler için tek seferlik ek hak. Profesyonel üyeler zaten sınırsız teklif verebilir.", items: Object.values(OFFER_CREDIT_PACKS) },
                { title: "Talebi öne çıkarma", intro: "Alıcı olarak talebinin görünürlüğünü seçtiğin süre boyunca artırır. Teklif geleceğini garanti etmez.", items: Object.values(FEATURE_BOOST_OPTIONS) },
              ].map(({ title, intro, items }) => (
                <div key={title}>
                  <h4 className="font-semibold text-white">{title}</h4>
                  <p>{intro}</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {items.map(item => <li key={item.label} className="rounded-lg bg-white/10 px-3 py-1">{item.label} · ₺{item.priceTry.toLocaleString("tr-TR")}</li>)}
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
  return (
    <footer className="border-t border-teal-900/8 bg-[#f4f7f6] px-5 py-14 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[76rem] flex-col gap-10 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/"
            className="text-[1.65rem] font-semibold tracking-[-0.06em] text-[#0f1f1d]"
          >
            tale<span className="text-teal-800/38">po</span>
          </Link>
          <p className="mt-2 text-sm text-teal-950/38">Yaz → karşılaştır → seç.</p>
        </div>
        <nav className="flex flex-wrap gap-x-7 gap-y-2 text-sm text-teal-950/42">
          <a href="#kategoriler" className="transition hover:text-[#0f1f1d]">
            Kategoriler
          </a>
          <a href="#nasil" className="transition hover:text-[#0f1f1d]">
            Nasıl çalışır
          </a>
          <a href="#planlar" className="transition hover:text-[#0f1f1d]">
            Planlar
          </a>
          <Link href="/talep" className="transition hover:text-[#0f1f1d]">
            Talep oluştur
          </Link>
          <Link href="/kullanim-kosullari" className="transition hover:text-[#0f1f1d]">
            Kullanım koşulları
          </Link>
          <Link href="/gizlilik-politikasi" className="transition hover:text-[#0f1f1d]">
            Gizlilik
          </Link>
        </nav>
      </div>
      <p className="mx-auto mt-10 max-w-[76rem] text-xs text-teal-950/28">
        © 2026 Talepo. Tüm hakları saklıdır.
      </p>
      {/* Talep kapakları: gece görüntüsü NASA Black Marble (kamu malı); 19 ilçe noktası OpenStreetMap (ODbL, atıf zorunlu). */}
      <p className="mx-auto mt-2 max-w-[76rem] text-[11px] text-teal-950/28">
        Talep kapağı görselleri: NASA Black Marble. Konum verisi: Wikidata, © OpenStreetMap katkıcıları.
      </p>
    </footer>
  );
}
