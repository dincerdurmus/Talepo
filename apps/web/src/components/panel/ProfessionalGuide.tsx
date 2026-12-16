import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";
import type { FeatureKey } from "@/lib/membership/entitlements";
import { OFFER_INTELLIGENCE_MIN_OTHERS } from "@/lib/monetization/offer-intelligence";

const tools = [
  {
    key: "hot_opportunities",
    title: "Fırsatlar",
    panelBenefit: "İşinize uygun talepleri bulun.",
    panelHow: `Fırsatlar’da önerilen talepleri inceleyin. Örneğin bir katalog baskı talebini açıp adet, teslim yeri ve tarihine bakın. İşi karşılayabiliyorsanız talep sayfasından teklif verin.`,
    benefit: "İşine uygun talepleri bul",
    how: "Fırsatlar’da sana önerilen talepleri incele. Örneğin bir katalog baskı talebini açıp adet, teslim yeri ve tarihine bak. İşi karşılayabiliyorsan talep sayfasından teklif ver.",
    href: "/panel/firsatlar",
    action: "Fırsatları aç",
  },
  {
    key: "saved_searches",
    title: "Takiplerim",
    panelBenefit: "Aradığınız işler için bildirim alın.",
    panelHow: `Takiplerim’de “Yeni takip” seçeneğini açın. Örneğin İstanbul’daki kartvizit talepleri için kategori ve şehir filtrelerini kaydedin. Bildirimleri açarsanız yeni eşleşmeler Talepo’da görünür.`,
    benefit: "Yeni bir iş geldiğinde haber al",
    how: "Takiplerim’de Yeni takip’i seç. Örneğin İstanbul’daki kartvizit talepleri için kategori ve şehir filtrelerini kaydet. Bildirimi açarsan yeni eşleşmeler Talepo’da görünür.",
    href: "/panel/takiplerim",
    action: "Takiplerimi aç",
  },
  {
    key: "talepo_radar",
    title: "Talepo Radar",
    panelBenefit: "Yoğun ilgi gören talepleri keşfedin.",
    panelHow: `Radar, taleplere gelen tekliflerin sayısını ve hızını dikkate alır. Örneğin kartvizit işlerini takip ederken yoğun ilgi gören bir ambalaj talebini de keşfedebilirsiniz.`,
    benefit: "Takibinin dışındaki işleri keşfet",
    how: "Fırsatlar’da Radar’ı aç. Örneğin kartvizit işlerini takip ederken yoğun ilgi gören bir ambalaj talebini de görebilirsin. Radar, gelen tekliflerin sayısını ve hızını dikkate alır.",
    href: "/panel/firsatlar?view=radar",
    action: "Radar’ı aç",
  },
  {
    key: "professional_analytics",
    title: "Teklif Zekâsı",
    panelBenefit: "Fiyatınızı diğer tekliflerle karşılaştırın.",
    panelHow: `Teklifinizi gönderdikten sonra aynı talebe en az ${OFFER_INTELLIGENCE_MIN_OTHERS} uygun teklif daha gelirse fiyatınızı diğer tekliflerle anonim olarak karşılaştırabilirsiniz. Diğer firmaların adı ve teklif metni gizli kalır.`,
    benefit: "Verdiğin fiyatı karşılaştır",
    how: `Teklifini gönderdikten sonra Tekliflerim’i aç. Aynı talebe en az ${OFFER_INTELLIGENCE_MIN_OTHERS} başka uygun teklif geldiğinde fiyatının dağılımdaki yerini görürsün. Diğer firmaların adı ve teklif metni gizli kalır.`,
    href: "/panel/teklifler",
    action: "Tekliflerimi aç",
  },
  {
    key: "basic_market_insights",
    title: "Analiz",
    panelBenefit: "Son 30 gündeki talep ve bütçeleri inceleyin.",
    panelHow: `Analiz’de platform özetini açın. Son 30 günde yayımlanan talep sayısını ve ortalama bütçeyi inceleyin. Bu tutar alıcıların belirttiği bütçedir. Gerçekleşen satış fiyatı farklı olabilir.`,
    benefit: "Platformdaki talebi incele",
    how: "Analiz’de platform özetini aç. Son 30 günde yayımlanan talep sayısını ve ortalama bütçeyi incele. Bu tutar alıcıların belirttiği bütçedir. Gerçekleşen satış fiyatı farklı olabilir.",
    href: "/panel/analiz",
    action: "Analizi aç",
  },
] as const;

export function ProfessionalGuide({
  features,
  panel = false,
}: {
  features?: Partial<Record<FeatureKey, boolean>>;
  panel?: boolean;
}) {
  return (
    <section id="profesyonel-rehber" aria-label="Profesyonel kullanım rehberi"
      className={panel ? "tp-plan-guide" : "scroll-mt-24 rounded-3xl bg-[#102925] p-5 text-white sm:p-8"}>
      {panel ? (
        <>
          <a href="#planim"><ArrowLeft size={17} aria-hidden />Planıma dön</a>
          <h2>Pro araçları</h2>
        </>
      ) : (
        <h3 className="mb-5 text-xl font-semibold tracking-tight sm:text-2xl">Profesyonel nasıl kullanılır?</h3>
      )}
      <div className={panel ? undefined : "divide-y divide-white/15 border-y border-white/15"}>
        {tools.map((tool) => (
          <details key={tool.key} className="group">
            <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded py-4 focus-visible:outline-2 focus-visible:outline-teal-200 sm:grid-cols-[10rem_1fr_auto] [&::-webkit-details-marker]:hidden">
              <span className="font-semibold text-teal-200">{tool.title}</span>
              <span className="col-start-1 text-sm text-white/85 sm:col-start-2 sm:text-base">{panel ? tool.panelBenefit : tool.benefit}</span>
              <ChevronDown aria-hidden className="col-start-2 row-span-2 row-start-1 size-5 group-open:rotate-180 sm:col-start-3 sm:row-span-1" />
            </summary>
            <div id={`rehber-${tool.key}`} className="scroll-mt-40 max-w-2xl pb-5 text-sm leading-6 text-white/85 sm:ml-[10.75rem]">
              <p>{panel ? tool.panelHow : tool.how}</p>
              {features?.[tool.key] && <Link className="mt-2 inline-flex min-h-11 items-center font-semibold text-teal-200 underline underline-offset-4" href={tool.href}>{tool.action}</Link>}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
