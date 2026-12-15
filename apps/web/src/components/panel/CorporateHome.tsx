import Link from "next/link";
import { ArrowRight, BadgeCheck, Building2, Check, ImagePlus } from "lucide-react";

import { PersonalPlanMismatchBanner } from "@/components/panel/PersonalPlanMismatchBanner";
import { buildOutgoingOffersPath } from "@/lib/offer/outgoing-offer-inbox";
import type { CorporateHomeData } from "@/server/company/corporate-home-data";

/**
 * FİRMA ANA SAYFASI (kurucu, 2026-12-06: "teknoloji firmasına yakışır bir
 * hale gelsin", tasarım onayı aynı gün; canvas "Talepo firma tarafı").
 *
 * Üstte firmanın yüzü: kapak, logo, ad, doğrulama ve profil doluluğu. Altında
 * gerçek sayılar, uygun talepler, profil adımları, teklif hakkı ve ekip.
 * Sayıların hepsi kayıtlardan gelir (server/company/corporate-home-data.ts).
 */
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

const CARD = "rounded-[22px] border border-teal-950/[0.08] bg-white";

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
  const kpis = [
    {
      label: "Kategorine uyan açık talep",
      value: metrics ? String(metrics.matchedOpen) : "–",
      note: "Talepleri keşfet",
      href: "/panel/talepler",
    },
    {
      label: "Verdiğin teklif",
      value: metrics ? String(metrics.offersTotal) : "–",
      note: metrics && metrics.offersWaiting > 0 ? `${metrics.offersWaiting} teklif yanıt bekliyor` : "Tekliflerim",
      href: "/panel/teklifler",
    },
    {
      label: "Kabul edilen teklif",
      value: metrics ? String(metrics.offersAccepted) : "–",
      note:
        metrics && metrics.offersTotal > 0
          ? `Kabul oranı %${Math.round((metrics.offersAccepted / metrics.offersTotal) * 100)}`
          : "Henüz teklif yok",
      href: buildOutgoingOffersPath({ filter: "accepted" }),
    },
    {
      label: "Okunmamış mesaj",
      value: String(unreadMessages),
      note: "Mesajlara git",
      href: "/panel/mesajlar",
    },
  ];

  return (
    <div className="space-y-5 pb-8">
      {personalPlanMismatchDetail ? (
        <PersonalPlanMismatchBanner detail={personalPlanMismatchDetail} />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3 px-1 pt-1">
        <div className="min-w-0">
          <h1 className="tp-display [overflow-wrap:anywhere] text-[28px] font-bold leading-tight tracking-[-0.02em] text-[#0b2522] sm:text-[30px]">
            {greetingName ? `Merhaba, ${greetingName}` : name}
          </h1>
          <p className="mt-1.5 text-sm text-[#4b635f] [overflow-wrap:anywhere]">
            {metrics && metrics.matchedOpen > 0
              ? `Kategorilerine uyan ${metrics.matchedOpen} açık talep var.`
              : "Talepleri, teklifleri ve mesajları buradan takip edebilirsin."}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {company ? (
            <Link
              href={`/panel/firma`}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-teal-950/15 bg-white px-2 max-sm:grow sm:px-4 text-sm font-semibold text-[#0b2522] transition hover:border-teal-950/30"
            >
              Firma profili
            </Link>
          ) : null}
          <Link
            href="/panel/talepler"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0b2522] px-2 max-sm:grow sm:px-[18px] text-sm font-semibold text-white transition hover:bg-black"
          >
            Talepleri keşfet
          </Link>
        </div>
      </div>

      <section className={`${CARD} overflow-hidden`}>
        <div
          className={`relative flex h-32 items-start justify-end p-4 sm:h-[168px] ${company?.coverUrl ? "bg-cover bg-center" : "tp-dots"}`}
          style={company?.coverUrl ? { backgroundImage: `url(${company.coverUrl})` } : undefined}
        >
          {!company?.coverUrl && canManageProfile ? (
            <Link
              href="/panel/firma"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 text-[13px] font-semibold text-white transition hover:bg-white/20"
            >
              <ImagePlus className="h-4 w-4" aria-hidden />
              Kapak görseli ekle
            </Link>
          ) : null}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-5 px-5 pb-5 sm:px-7 sm:pb-6">
          <div className="flex min-w-0 flex-wrap items-end gap-4 sm:gap-5">
            {/* Logo kapağın üstünde durur (kurucu, 2026-12-06: "profil fotoğrafı kapağın altında kalmış"). */}
            <div className="relative z-10 -mt-10 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[22px] border-4 border-white bg-white shadow-[0_10px_30px_rgba(11,37,34,0.16)] sm:-mt-[52px] sm:h-[104px] sm:w-[104px] sm:rounded-[24px]">
              {company?.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={company.logoUrl} alt={`${name} logosu`} className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-9 w-9 text-teal-900/30" aria-hidden />
              )}
            </div>
            <div className="min-w-0 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="tp-display min-w-0 [overflow-wrap:anywhere] text-[22px] font-bold leading-tight tracking-[-0.02em] text-[#0b2522] sm:text-[28px]">
                  {name}
                </p>
                {company?.isVerified ? (
                  <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-[#ccfbf1] px-2.5 text-xs font-bold text-[#115e59]">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden />
                    Doğrulandı
                  </span>
                ) : null}
                <span className="inline-flex h-[26px] items-center rounded-full bg-[#1e293b] px-2.5 text-xs font-bold text-white">
                  Plan · {planLabel}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-[#4b635f] [overflow-wrap:anywhere]">
                {[
                  company?.location,
                  company && company.categoryNames.length > 0 ? company.categoryNames.slice(0, 3).join(", ") : null,
                  company && company.memberCount > 1 ? `${company.memberCount} kişilik ekip` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || (canManageProfile
                    ? "Profil bilgilerini ekle, müşteriler seni daha iyi tanısın."
                    : "Profil bilgilerini firma sahibi düzenleyebilir.")}
              </p>
            </div>
          </div>
          {profile && profile.percent < 100 ? (
            <Link
              href="/panel/firma"
              className="flex items-center gap-3.5 rounded-2xl bg-[#f3f8f6] px-4 py-3 transition hover:bg-[#e8f1ee]"
            >
              <span
                className="flex h-14 w-14 items-center justify-center rounded-full"
                style={{ background: `conic-gradient(#0f766e 0 ${profile.percent}%, #d5e4e0 ${profile.percent}% 100%)` }}
                aria-hidden
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f3f8f6] text-[13px] font-bold text-[#0b2522]">
                  %{profile.percent}
                </span>
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#0b2522]">
                  Profil {missing.length} adım eksik
                </span>
                <span className="block text-[13px] font-semibold text-[#0f766e]">
                  {canManageProfile ? "Profili tamamla" : "Profili gör"}
                </span>
              </span>
            </Link>
          ) : null}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-3.5">
        {kpis.map((kpi) => (
          <Link key={kpi.label} href={kpi.href} className={`${CARD} flex min-w-0 flex-col p-3 transition hover:-translate-y-0.5 sm:p-[18px]`}>
            <p className="min-h-10 text-[13px] leading-5 text-[#4b635f]">{kpi.label}</p>
            <p className="tp-display mt-1 text-[28px] [overflow-wrap:anywhere] font-bold leading-none tracking-[-0.02em] text-[#0b2522] sm:text-[34px]">
              {kpi.value}
            </p>
            <p className="mt-auto pt-3 text-[13px] font-semibold text-[#0f766e]">{kpi.note}</p>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section className={`${CARD} min-w-0 flex-[999_1_520px] p-5 sm:p-[22px]`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">Sana uygun yeni talepler</h2>
            <Link href="/panel/talepler" className="inline-flex min-h-11 shrink-0 items-center text-[13px] font-semibold text-[#0f766e]">
              Tümünü gör
            </Link>
          </div>
          {data && data.requests.length > 0 ? (
            <ul className="mt-3">
              {data.requests.map((request) => (
                <li key={request.id} className="flex items-center gap-3.5 border-t border-teal-950/[0.07] py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[#0b2522]">{request.title}</p>
                    <p className="mt-0.5 truncate text-[13px] text-[#4b635f]">{request.meta}</p>
                  </div>
                  <Link
                    href={request.href}
                    aria-label={`${request.title} talebini incele`}
                    className="inline-flex min-h-10 shrink-0 items-center rounded-xl bg-[#0f766e] px-3.5 text-[13px] font-semibold text-white transition hover:bg-[#115e59]"
                  >
                    İncele
                  </Link>
                </li>
              ))}
            </ul>
          ) : !data ? (
            <p role="status" className="mt-4 rounded-2xl bg-[#f3f8f6] px-4 py-5 text-sm text-[#4b635f]">
              Firma bilgileri yüklenemedi. Talepleri görmek için “Tümünü gör” bağlantısını kullanabilirsin.
            </p>
          ) : (
            <div className="mt-4 rounded-2xl bg-[#f3f8f6] px-4 py-5">
              <p className="text-sm font-semibold text-[#0b2522]">Şu an sana düşen açık talep yok.</p>
              <p className="mt-1 text-[13px] leading-5 text-[#4b635f]">
                {company?.categoryNames.length
                  ? "Yeni bir talep kategorilerinle eşleştiğinde burada görünür."
                  : canManageProfile
                    ? "İlgili talepleri görmek için hizmet kategorilerini ekle."
                    : "Hizmet kategorilerini firma sahibi ekleyebilir."}
              </p>
              <Link href="/panel/firma" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-[#0f766e]">
                {canManageProfile ? "Kategorileri düzenle" : "Firma profilini gör"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          {profile ? (
            <section className={`${CARD} p-5 sm:p-[22px]`}>
              <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">{canManageProfile ? "Profilini güçlendir" : "Firma profili"}</h2>
              <p className="mt-1 text-[13px] text-[#4b635f]">Müşteriler teklifinle birlikte profilini görür.</p>
              <ul className="mt-3">
                {profile.steps.map((step) => (
                  <li key={step.key} className="flex items-center gap-2.5 py-2 text-sm">
                    {step.done ? (
                      <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-[#0f766e]">
                        <Check className="h-3 w-3 text-white" strokeWidth={3.5} aria-hidden />
                      </span>
                    ) : (
                      <span className="h-5 w-5 rounded-full border-2 border-dashed border-[#93aaa5]" aria-hidden />
                    )}
                    <span className={`flex-1 ${step.done ? "text-[#4b635f]" : "text-[#0b2522]"}`}>
                      {step.label}
                      <span className="sr-only">{step.done ? ", tamam" : ", eksik"}</span>
                    </span>
                    {!step.done && canManageProfile ? (
                      <Link href="/panel/firma" className="text-[13px] font-semibold text-[#0f766e]">
                        Ekle
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="rounded-[22px] bg-[#0b2522] p-5 text-white sm:p-[22px]">
            <p className="text-[13px] text-[#99c9c0]">Teklif hakkı · {planLabel}</p>
            {quota.unlimited ? (
              <p className="tp-display mt-2 text-[26px] font-bold">Sınırsız teklif</p>
            ) : (
              <p className="tp-display mt-2 text-[28px] font-bold">
                {quota.remaining ?? 0}
                <span className="ml-1.5 text-[15px] font-medium text-[#b5d4ce]">teklif hakkı kaldı</span>
              </p>
            )}
            <Link href="/panel/plan" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-[#5eead4]">
              Planı gör
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </section>

          {canViewTeam && (
            <section className={`${CARD} flex items-center justify-between gap-3 p-5 sm:p-[22px]`}>
              <div className="min-w-0">
                <h2 className="tp-display text-[19px] font-semibold text-[#0b2522]">Ekip</h2>
                <div className="mt-2.5 flex">
                  {(data?.team ?? []).map((member, index) => (
                    <span
                      key={`${member.initials}-${index}`}
                      title={member.name}
                      className="-mr-2 inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-white text-xs font-bold text-white"
                      style={{ background: TEAM_COLORS[index % TEAM_COLORS.length] }}
                    >
                      {member.initials}
                    </span>
                  ))}
                </div>
              </div>
              <Link
                href="/panel/ekip"
                className="inline-flex min-h-10 shrink-0 items-center rounded-xl border border-teal-950/15 px-3.5 text-[13px] font-semibold text-[#0b2522] transition hover:border-teal-950/30"
              >
                {canManageProfile ? "Ekibi yönet" : "Ekibi gör"}
              </Link>
            </section>
          )}

          <nav aria-label="Kısayollar" className={`${CARD} p-2`}>
            <Link href="/panel/analiz" className="flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-semibold text-[#0b2522] hover:bg-[#f3f8f6]">
              Analiz
              <ArrowRight className="h-4 w-4 text-[#4b635f]" aria-hidden />
            </Link>
            {canTrack && (
              <Link href="/panel/takiplerim" className="flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-semibold text-[#0b2522] hover:bg-[#f3f8f6]">
                Takiplerim
                <ArrowRight className="h-4 w-4 text-[#4b635f]" aria-hidden />
              </Link>
            )}
            <Link href="/panel/envanter" className="flex min-h-11 items-center justify-between rounded-xl px-3 text-sm font-semibold text-[#0b2522] hover:bg-[#f3f8f6]">
              Gizli envanter
              {hasHiddenInventory ? (
                <span className="rounded-full bg-[#dff4d9] px-2.5 py-0.5 text-xs font-semibold text-[#2f6b34]">Açık</span>
              ) : (
                <span className="rounded-full bg-[#fbf4ea] px-2.5 py-0.5 text-xs font-semibold text-[#7a4e1a]">Ücretli eklenti</span>
              )}
            </Link>
          </nav>
        </div>
      </div>
    </div>
  );
}

const TEAM_COLORS = ["#0f766e", "#1e293b", "#b45309", "#475569", "#93aaa5"];
