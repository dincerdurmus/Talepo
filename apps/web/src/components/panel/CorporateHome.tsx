import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, Bell, Boxes, Building2, ChartNoAxesColumn, Check, ChevronRight, CircleCheck, Compass, ImagePlus, Layers, MessageCircle, Send, Users } from "lucide-react";

import { PersonalPlanMismatchBanner } from "@/components/panel/PersonalPlanMismatchBanner";
import { buildOutgoingOffersPath } from "@/lib/offer/outgoing-offer-inbox";
import type { CorporateHomeData } from "@/server/company/corporate-home-data";

import { CardHeading, RequestThumb, SummaryMetrics, Welcome } from "./sayfam/SayfamSummary";

type CorporateHomeProps = {
  companyName: string;
  planLabel: string;
  greetingName: string | null;
  unreadMessages: number;
  quota: { unlimited: boolean; remaining: number | null };
  /** Feature key: hidden_inventory (company-only paid add-on). */
  hasHiddenInventory?: boolean;
  /** Kişisel plan firma planından yüksekse uyarı metni. */
  personalPlanMismatchDetail?: string | null;
  canManageProfile: boolean;
  canViewTeam: boolean;
  canTrack: boolean;
  data: CorporateHomeData | null;
};

export function CorporateHome({
  companyName,
  planLabel,
  greetingName,
  unreadMessages,
  quota,
  hasHiddenInventory = false,
  personalPlanMismatchDetail = null,
  canManageProfile,
  canViewTeam,
  canTrack,
  data,
}: CorporateHomeProps) {
  const company = data?.company;
  const name = company?.name ?? companyName;
  const profile = data?.profile;
  const missing = profile?.steps.filter((step) => !step.done) ?? [];
  const metrics = data?.metrics;
  const categories = company?.categoryNames ?? [];
  const hint = !metrics
    ? "Firma bilgileri yüklenemedi. Lütfen biraz sonra tekrar deneyin."
    : metrics.matchedOpen
      ? `${categories.length === 1 ? `${categories[0]} kategorisinde` : "Kategorilerinize uygun"} ${metrics.matchedOpen} açık talep var.`
      : "Talepleri, tekliflerinizi ve mesajlarınızı buradan takip edebilirsiniz.";

  return (
    <div className="sf-home sf-biz">
      {personalPlanMismatchDetail && <PersonalPlanMismatchBanner detail={personalPlanMismatchDetail} />}
      <Welcome corporate greeting={greetingName ? `Merhaba, ${greetingName}` : name} hint={hint}>
        <Link href="/panel/talepler" className="sf-primary"><Compass size={19} aria-hidden /> Talepleri keşfet</Link>
      </Welcome>
      <SummaryMetrics items={[
        { label: "Uygun talep", value: metrics?.matchedOpen ?? null, href: "/panel/talepler", icon: Compass, highlight: true },
        { label: "Verilen teklif", value: metrics?.offersTotal ?? null, href: "/panel/teklifler", icon: Send,
          note: metrics?.offersWaiting ? `${metrics.offersWaiting} teklif yanıt bekliyor` : undefined },
        { label: "Kabul edilen", value: metrics?.offersAccepted ?? null, href: buildOutgoingOffersPath({ filter: "accepted" }), icon: CircleCheck,
          note: metrics?.offersTotal ? `Kabul oranı %${Math.round(100 * metrics.offersAccepted / metrics.offersTotal)}` : undefined },
        { label: "Okunmamış mesaj", value: unreadMessages, href: "/panel/mesajlar", icon: MessageCircle },
      ]} />
      <div className="sf-dashboard">
        <section className="sf-card">
          <CardHeading title="Size uygun talepler" href="/panel/talepler" />
          {data?.requests.map((request) => (
            <Link key={request.id} href={request.href} className="sf-taskRow sf-companyRow" prefetch={false}>
              <RequestThumb item={request} />
              <span className="sf-taskInfo">
                <span className="sf-taskMeta sf-cat">{request.categoryName}</span>
                <span className="sf-taskTitle">{request.title}</span>
                <span className="sf-taskMeta">{request.meta}</span>
              </span>
              <span className="sf-taskDo">İncele <ArrowRight size={16} aria-hidden /></span>
            </Link>
          ))}
          {!data ? (
            <p className="sf-empty" role="status">Talepler yüklenemedi. “Tümünü gör” bağlantısından açık taleplere ulaşabilirsiniz.</p>
          ) : !data.requests.length && (
            <div className="sf-empty">
              <p>Şu an size uygun açık talep yok.</p>
              <p>{categories.length
                ? "Yeni bir talep kategorilerinizle eşleştiğinde burada görünecek."
                : canManageProfile ? "Eşleşmeler için hizmet kategorilerinizi ekleyin." : "Hizmet kategorilerini firma sahibi ekleyebilir."}</p>
              <Link href="/panel/firma">{canManageProfile ? "Kategorileri düzenle" : "Firma profilini gör"}</Link>
            </div>
          )}
        </section>
        <aside className="sf-coInfo">
          <section className="sf-coProfile">
            <div className={`sf-coPicture ${company?.coverUrl ? "" : "tp-dots"}`}>
              {company?.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={company.coverUrl} alt="" />
              ) : canManageProfile && (
                <Link href="/panel/firma"><ImagePlus size={16} aria-hidden />Kapak görseli ekle</Link>
              )}
            </div>
            <div className="sf-coSummary">
              <div className="relative z-10 -mt-10 inline-grid size-[72px] place-items-center overflow-hidden rounded-[22px] border-4 border-white bg-[#073b34] align-top text-[#a7f4e1]">
                {company?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={company.logoUrl} alt={`${name} logosu`} className="size-full object-cover" />
                ) : <Building2 size={32} aria-hidden />}
              </div>
              <Link href="/panel/firma" className="sf-coLink">Firma profili <ArrowUpRight size={16} aria-hidden /></Link>
              <h2>{name} {company?.isVerified && <BadgeCheck size={22} aria-label="Doğrulanmış firma" />}</h2>
              <p>{[company?.location, ...categories.slice(0, 3)].filter(Boolean).join(" · ")}</p>
              {profile && (
                <>
                  <Link href="/panel/firma" className="sf-progressBlock">
                    <span>Profil doluluğu <span>%{profile.percent}</span></span>
                    <span className="sf-meter"><i style={{ width: `${profile.percent}%` }} /></span>
                    <span>{canManageProfile && missing.length > 0 ? "Profili tamamla" : "Profili gör"} <ArrowRight size={16} aria-hidden /></span>
                  </Link>
                  <details className="sf-steps">
                    <summary>{missing.length ? `${missing.length} adım eksik` : "Profil adımları"}</summary>
                    <ul>
                      {profile.steps.map((step) => (
                        <li key={step.key}>
                          {step.label}
                          {step.done ? <Check size={15} aria-label="Tamamlandı" /> : canManageProfile
                            ? <Link href="/panel/firma">Ekle</Link> : <span>Eksik</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                </>
              )}
            </div>
          </section>
          <nav className="sf-coLinks" aria-label="Firma kısayolları">
            <Link href="/panel/plan">
              <span><Layers size={18} aria-hidden />{planLabel}</span>
              <span>{quota.unlimited ? "Sınırsız teklif" : quota.remaining == null ? "Planı gör" : `${quota.remaining} teklif kaldı`} <ChevronRight size={16} aria-hidden /></span>
            </Link>
            {canViewTeam && (
              <Link href="/panel/ekip" title={data?.team.map(member => member.name).join(", ")}>
                <span><Users size={18} aria-hidden />{canManageProfile ? "Ekibi yönet" : "Ekibi gör"}</span>
                <span>{company && `${company.memberCount} üye`} <ChevronRight size={16} aria-hidden /></span>
              </Link>
            )}
            {canTrack && (
              <Link href="/panel/takiplerim"><span><Bell size={18} aria-hidden />Takip ve uyarılar</span><ChevronRight size={16} aria-hidden /></Link>
            )}
            <Link href="/panel/analiz"><span><ChartNoAxesColumn size={18} aria-hidden />Analiz</span><ChevronRight size={16} aria-hidden /></Link>
            <Link href="/panel/envanter">
              <span><Boxes size={18} aria-hidden />Gizli envanter</span>
              <span>{hasHiddenInventory ? "Açık" : "Ücretli eklenti"} <ChevronRight size={16} aria-hidden /></span>
            </Link>
          </nav>
        </aside>
      </div>
    </div>
  );
}
