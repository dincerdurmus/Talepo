"use client";

import { ProfessionalPrice } from "@/components/pricing/ProfessionalPrice";
import { OfferPacks } from "./OfferPacks";
import { MairaCredits } from "./MairaCredits";
import { PlanSummary, PlanComparison } from "./PlanOverview";
import { ProfessionalGuide } from "./ProfessionalGuide";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";

import {
  FEATURE_META,
  PLAN_SUMMARY_FEATURE_KEYS,
} from "@/lib/membership/feature-meta";
import { getFeatureVisual } from "@/lib/membership/feature-visuals";
import {
  formatPersonalPlanMismatchDetail,
  hasPersonalPlanMismatch,
  TEAM_PLAN_SCOPE_NOTE,
} from "@/lib/membership/membership-rules";
import { PLAN_FEATURES } from "@/lib/membership/plan-visuals";
import {
  getAvailablePlans,
  PLAN_DEFINITIONS,
  type PlanTierId,
} from "@/lib/membership/plans";
import {
  getPublicFacingPlanId,
  isSelfServeCheckoutPlan,
  PROFESSIONAL_WORKSPACE_NOTE,
  PUBLIC_PLAN_TAGLINES,
  toPublicPlanId,
} from "@/lib/membership/product-packaging";
import type { EntitlementDTO } from "@/lib/membership/serialize";
import { FeatureInfoTooltip } from "./FeatureInfoTooltip";
import { PRO_FEATURE_PRESENTATION } from "@/lib/membership/feature-presentation";

import { PersonalPlanMismatchBanner } from "./PersonalPlanMismatchBanner";

/**
 * Ham enum kullanıcıya gösterilmez (2026-09-15). "PAST_DUE" yazan bir satır,
 * ödeme sorunu yaşayan kullanıcının anlaması gereken TEK satırdı.
 */
const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Aktif",
  PENDING: "Ödeme doğrulanıyor",
  PAST_DUE: "Ödeme alınamadı",
  CANCEL_AT_PERIOD_END: "Dönem sonunda sona erecek",
  CANCELED: "İptal edildi",
  EXPIRED: "Süresi doldu",
  INACTIVE: "Pasif",
};

export type CompanyOption = {
  id: string;
  name: string;
};

const DETAIL_GROUPS = [
  {
    id: "capture",
    title: "Keşfet",
    keys: [
      "talepo_radar",
      "hot_opportunities",
      "saved_searches",
      "smart_matching",
      "advanced_filters",
    ] as const,
  },
  {
    id: "analyze",
    title: "Karar ver",
    keys: ["professional_analytics", "competition_signals"] as const,
  },
  {
    id: "offer",
    title: "Ölç",
    keys: ["basic_market_insights"] as const,
  },
  {
    id: "follow-up",
    title: "Takip et",
    keys: ["smart_alerts", "watchlist", "budget_change_alerts"] as const,
  },
] as const;

const SECTION_INFO: Record<
  string,
  { label: string; description: string }
> = {
  capture: {
    label: "Keşfet",
    description:
      "Yeni fırsatları bulma ve kriterlerinize uygun talepleri ayırt etme araçları.",
  },
  analyze: {
    label: "Karar ver",
    description:
      "Bir fırsata teklif verip vermemeyi ve teklif stratejinizi değerlendirmenize yardımcı olan araçlar.",
  },
  offer: {
    label: "Ölç",
    description:
      "Platform talep özeti ve performans görünürlüğüyle sonuçlarınızı takip etmenize yardımcı olan araçlar.",
  },
  "follow-up": {
    label: "Takip et",
    description:
      "Belirlediğiniz kriterleri sürekli izleyerek yeni eşleşmelerden haberdar olmanızı sağlayan araçlar.",
  },
};

function planFeatureTooltipDescription(
  key: string,
  subjectType: EntitlementDTO["subject"]["type"],
): string | undefined {
  if (key === "smart_matching") {
    return subjectType === "company"
      ? "Talepo şirket profiliniz ve desteklenen çalışma alanı sinyalleriyle fırsat uygunluğunu değerlendirir."
      : "Talepo kayıtlı tercihleriniz ve desteklenen kişisel eşleşme sinyalleriyle fırsatların size ne kadar ilgili olduğunu değerlendirir.";
  }
  return undefined;
}

function planFeatureLabel(key: string): string {
  if (key === "smart_alerts") return "Anlık bildirimler";
  if (key === "saved_searches") return "Takiplerim";
  const presentation =
    PRO_FEATURE_PRESENTATION[key as keyof typeof PRO_FEATURE_PRESENTATION];
  return (
    presentation?.label ??
    FEATURE_META[key as keyof typeof FEATURE_META]?.label ??
    key
  );
}


type BillingStatusProps = {
  subscriptionStatus?: string;
  pendingCheckout?: boolean;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd?: boolean;
  providerStatus?:
    | "NONE"
    | "MOCK_DEV"
    | "IYZICO_READY"
    | "IYZICO_CONFIGURED"
    | "EXTERNAL_BLOCKED";
  mockBillingEnabled?: boolean;
  /** From URL ?billing=pending after checkout redirect */
  redirectPending?: boolean;
};

type PlanManagerProps = {
  entitlements: EntitlementDTO;
  companies?: CompanyOption[];
  mockUpgradeEnabled?: boolean;
  billing?: BillingStatusProps;
  /** Company billing mutations: OWNER only. Personal always true. */
  mockCreditsEnabled?: boolean;
  canMutateBilling?: boolean;
  showPlanChoices?: boolean;
};

export function PlanManager({
  entitlements,
  companies = [],
  mockUpgradeEnabled = false,
  billing,
  mockCreditsEnabled = false,
  canMutateBilling = true,
  showPlanChoices = true,
}: PlanManagerProps) {
  const router = useRouter();
  const managementRef = useRef<HTMLDetailsElement>(null);
  const teamRef = useRef<HTMLDetailsElement>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const billingPending =
    Boolean(billing?.redirectPending) || Boolean(billing?.pendingCheckout);
  const checkoutAvailable =
    canMutateBilling &&
    (Boolean(billing?.mockBillingEnabled) ||
      billing?.providerStatus === "MOCK_DEV" ||
      billing?.providerStatus === "IYZICO_READY");

  const publicPlanId = getPublicFacingPlanId(
    entitlements.storedPlanTier,
    entitlements.effectivePlanTier,
  );
  const activeFeatureKeys = PLAN_SUMMARY_FEATURE_KEYS.filter(
    (key) => entitlements.features[key],
  );
  const personalMismatch = hasPersonalPlanMismatch(entitlements);
  const mismatchDetail = personalMismatch
    ? formatPersonalPlanMismatchDetail(entitlements)
    : undefined;

  function canSelectPlan(planId: PlanTierId): boolean {
    if (!canMutateBilling) return false;
    if (planId === "PREMIUM" || planId === "CORPORATE") return false;
    if (publicPlanId === planId) return false;
    if (planId === "STANDARD") return mockUpgradeEnabled;
    if (
      isSelfServeCheckoutPlan(planId) &&
      checkoutAvailable &&
      publicPlanId === "STANDARD"
    ) {
      return true;
    }
    return mockUpgradeEnabled && planId === "PROFESSIONAL" && publicPlanId === "STANDARD";
  }

  function planButtonLabel(planId: PlanTierId): string {
    if (publicPlanId === planId) {
      return "Aktif plan";
    }
    if (planId === "STANDARD") {
      return mockUpgradeEnabled ? "Bireysel'e geç (test)" : "Ücretsiz başla";
    }
    const plan = PLAN_DEFINITIONS[planId];
    if (
      isSelfServeCheckoutPlan(planId) &&
      checkoutAvailable &&
      publicPlanId === "STANDARD"
    ) {
      return "Ödemeye geç";
    }
    if (mockUpgradeEnabled && planId === "PROFESSIONAL" && publicPlanId === "STANDARD") {
      return "Test yükselt";
    }
    /* Fiyat kartta zaten yazıyor; düğme ne yapılacağını söyler. */
    return `${plan.label}'e geç`;
  }

  /** Düğme kapalıysa nedenini düz Türkçe söyler; açıksa null. */
  function planBlockedReason(planId: PlanTierId): string | null {
    if (publicPlanId === planId || canSelectPlan(planId)) return null;
    if (!canMutateBilling) {
      return "Firma planını yalnızca firma sahibi değiştirebilir.";
    }
    if (!checkoutAvailable) {
      return "Ödeme henüz açılmadı. Fiyat bilgi amaçlıdır.";
    }
    return null;
  }

  function mountIyzicoCheckoutForm(checkoutFormContent: string) {
    // iyzico returns a script/HTML snippet that mounts into #iyzipay-checkout-form
    const host = document.getElementById("iyzipay-checkout-form");
    if (host) {
      host.innerHTML = "";
    }
    const wrapper = document.createElement("div");
    wrapper.innerHTML = checkoutFormContent;
    document.body.appendChild(wrapper);
    wrapper.querySelectorAll("script").forEach((oldScript) => {
      const script = document.createElement("script");
      if (oldScript.src) script.src = oldScript.src;
      script.textContent = oldScript.textContent;
      document.body.appendChild(script);
    });
  }

  async function startCheckout(planId: PlanTierId) {
    if (!canMutateBilling) {
      setError("Firma planı ve ödeme işlemleri için firma sahibi olmanız gerekir.");
      return;
    }
    setLoadingKey(planId);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planTier: planId }),
      });
      const result = (await response.json()) as {
        message?: string;
        checkoutUrl?: string;
        checkoutFormContent?: string;
        token?: string;
      };
      if (!response.ok) {
        throw new Error(result.message || "Ödeme başlatılamadı.");
      }
      if (result.checkoutFormContent) {
        mountIyzicoCheckoutForm(result.checkoutFormContent);
        setMessage("Ödeme formu açıldı. Planınız ödeme onaylanınca açılır.");
        return;
      }
      if (result.checkoutUrl) {
        // Ödeme sağlayıcısına tam-sayfa yönlendirme — event handler içinde kasıtlı navigasyon.
        // eslint-disable-next-line react-hooks/immutability
        window.location.href = result.checkoutUrl;
        return;
      }
      setMessage(result.message || "Ödeme doğrulanıyor…");
      router.refresh();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Ödeme başlatılırken hata oluştu.",
      );
    } finally {
      setLoadingKey(null);
    }
  }

  /**
   * ABONELİK İPTALİ — DÖNEM SONU (2026-09-15).
   *
   * Bu düğüm hiç yoktu: iptal fonksiyonu sağlayıcı katmanında yazılıydı ama
   * çağıranı olmadığı için ödeme yapan kullanıcı uygulama içinden iptal
   * edemiyordu. Politika kullanıcıya ONAYDAN ÖNCE aynen gösterilir; sürpriz
   * bırakmamak iptalin kendisi kadar önemlidir.
   */
  async function cancelSubscription(action: "cancel" | "resume") {
    if (action === "cancel") {
      const confirmed = window.confirm(
        [
          "Aboneliğinizi iptal etmek istediğinize emin misiniz?",
          "",
          "· İptal, içinde bulunduğunuz dönemin sonunda geçerli olur.",
          "· Yasal fesih, cayma ve iade haklarınız saklıdır.",
          "· Dönem sonuna kadar tüm ücretli özellikler açık kalır.",
          "· Dönem sonunda plan ücretsize döner, yeni tahsilat yapılmaz.",
        ].join("\n"),
      );
      if (!confirmed) return;
    }

    setLoadingKey(`billing-${action}`);
    setMessage(null);
    setError(null);
    try {
      const response = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
      };
      if (!response.ok || !result.ok) {
        throw new Error(result.message || "İşlem tamamlanamadı.");
      }
      setMessage(result.message || "İşlem başarılı.");
      router.refresh();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "İşlem sırasında bir hata oluştu.",
      );
    } finally {
      setLoadingKey(null);
    }
  }

  async function runAction(key: string, body: Record<string, unknown>) {
    setLoadingKey(key);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/membership", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = (await response.json()) as {
        message?: string;
        code?: string;
      };

      if (!response.ok) {
        throw new Error(result.message || "İşlem tamamlanamadı.");
      }

      if (key === "company-context") {
        // Hesap menüsüyle aynı şekilde, planı ve üst çubuğu yeni oturumla
        // birlikte yükle. Yalnızca router.refresh() eski hesabı gösterebiliyor.
        window.location.replace("/panel/plan");
        return;
      }

      setMessage(result.message || "İşlem başarılı.");
      router.refresh();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "İşlem sırasında bir hata oluştu.",
      );
    } finally {
      setLoadingKey(null);
    }
  }

  const company = entitlements.subject.type === "company";
  const pro = publicPlanId === "PROFESSIONAL";
  const managementLabel = !pro ? "Plan seçenekleri" : canMutateBilling ? "Aboneliği yönet" : "Abonelik bilgileri";
  const cancellationLink = <Link href="/kullanim-kosullari#iptal">İptal ve cayma hakları</Link>;
  const periodEnd = billing?.currentPeriodEnd ?? entitlements.expiresAt;
  const hasSubscription = billing?.subscriptionStatus && billing.subscriptionStatus !== "INACTIVE";
  const paymentNote = !canMutateBilling
    ? "Firma planı ve ödeme işlemlerini yalnızca firma sahibi yönetebilir."
    : checkoutAvailable
      ? billing?.mockBillingEnabled || billing?.providerStatus === "MOCK_DEV"
        ? "Test ödemesi açık. Gerçek tahsilat yapılmaz."
        : "Ödeme iyzico’nun güvenli sayfasında yapılır. Kart bilgileriniz Talepo’da tutulmaz."
      : mockUpgradeEnabled
        ? "Test yükseltmesi açık. Gerçek tahsilat yapılmaz."
        : "Ödeme henüz açılmadı. Fiyat bilgi amaçlıdır.";

  return (
    <div className="tp-plan-page" id="planim" data-plan={publicPlanId}>
      <div className="tp-plan-heading">
        <h1>Planım</h1>
        {companies.length > 0 ? (
          <div className="tp-plan-account">
            <select
              aria-label="Planını görmek istediğiniz hesap"
              value={company ? entitlements.subject.id : ""}
              disabled={loadingKey !== null}
              onChange={(event) => {
                void runAction("company-context", {
                  action: "set-company-context",
                  companyId: event.target.value || null,
                });
              }}
            >
              <option value="">Kişisel hesap</option>
              {companies.map((option) => (
                <option key={option.id} value={option.id}>{option.name}</option>
              ))}
            </select>
            <ChevronDown size={17} aria-hidden />
          </div>
        ) : (
          <span className="tp-plan-subject">{company ? entitlements.subject.name : "Kişisel hesap"}</span>
        )}
      </div>

      <PlanSummary
        entitlements={entitlements}
        endDate={periodEnd && !entitlements.isExpired ? formatDate(periodEnd) : undefined}
      />
      {entitlements.isExpired && entitlements.expiresAt && (
        <p className="tp-plan-note">Önceki planınız {formatDate(entitlements.expiresAt)} tarihinde sona erdi.</p>
      )}
      {personalMismatch && (
        <PersonalPlanMismatchBanner detail={mismatchDetail} />
      )}
      {billingPending && (
        <p className="tp-plan-note" role="status">
          Ödemeniz doğrulanıyor. Onay geldiğinde plan haklarınız otomatik olarak açılır.
        </p>
      )}
      {(message || error) && (
        <p className="tp-plan-note" role={error ? "alert" : "status"}>{error || message}</p>
      )}
      <div className="tp-plan-balances">
        <MairaCredits key={entitlements.subject.id + publicPlanId} />
        {!pro && showPlanChoices && (
          <OfferPacks
            bonus={entitlements.quota.bonusCredits}
            exhausted={entitlements.quota.remaining === 0}
            pending={loadingKey !== null}
            onTest={mockCreditsEnabled && canMutateBilling
              ? pack => void runAction(pack, { action: "buy-credits", pack, attempt: crypto.randomUUID() })
              : undefined}
          />
        )}
      </div>
      {showPlanChoices && <PlanComparison company={company} />}

      <div className="tp-plan-notes">
        <p>Gizli Envanter ayrıca ücretlendirilir. <span>{paymentNote}</span></p>
        {pro ? (
          <div className="tp-plan-shortcuts">
            <a href="#plan-yonetimi" onClick={() => {
              if (managementRef.current) managementRef.current.open = true;
            }}>{managementLabel}</a>
            {company && (
              <a href="#ekip-haklari" onClick={() => {
                if (teamRef.current) teamRef.current.open = true;
              }}>Ekip hakları</a>
            )}
          </div>
        ) : cancellationLink}
      </div>

      {company && (
        <details id="ekip-haklari" ref={teamRef} className="tp-plan-fold">
          <summary>Ekip hakları<ChevronDown size={18} aria-hidden /></summary>
          <p>{TEAM_PLAN_SCOPE_NOTE}</p>
        </details>
      )}
      <details
        ref={managementRef}
        id="plan-yonetimi"
        className="tp-plan-fold"
        open={billingPending || checkoutAvailable || mockUpgradeEnabled || Boolean(hasSubscription)}
      >
        <summary>
          {managementLabel}
          <ChevronDown size={18} aria-hidden />
        </summary>
        {hasSubscription && billing?.subscriptionStatus && (
          <div className="space-y-2">
            <p className="text-sm text-teal-950/80">
              Abonelik durumu:{" "}
              <strong className="font-normal text-[#0f1f1d]">
                {SUBSCRIPTION_STATUS_LABELS[billing.subscriptionStatus] ??
                  billing.subscriptionStatus}
              </strong>
              {billing.currentPeriodEnd
                ? ` · dönem sonu: ${formatDate(billing.currentPeriodEnd)}`
                : ""}
            </p>

            {canMutateBilling &&
              (billing.cancelAtPeriodEnd ? (
                <p className="text-sm text-teal-950/60">
                  Aboneliğiniz
                  {billing.currentPeriodEnd
                    ? ` ${formatDate(billing.currentPeriodEnd)} tarihinde`
                    : " dönem sonunda"}{" "}
                  sona erecek. O tarihe kadar tüm özellikler açık kalır ve yeni
                  tahsilat yapılmaz.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => cancelSubscription("cancel")}
                  disabled={loadingKey === "billing-cancel"}
                  className="text-sm font-medium text-teal-950/80 underline underline-offset-4 transition hover:text-[#8b352b] disabled:opacity-60"
                >
                  {loadingKey === "billing-cancel"
                    ? "İptal ediliyor…"
                    : "Aboneliği iptal et"}
                </button>
              ))}
          </div>
        )}

        <p>Talep oluşturmak ücretsizdir. Profesyonel üyelik ödeme onaylanınca açılır.</p>
        {showPlanChoices && (
          <div className="grid gap-5 lg:grid-cols-2">
            {getAvailablePlans().map((plan) => {
              const isCurrent = publicPlanId === plan.id;
              return (
                <article
                  key={plan.id}
                  className="relative flex flex-col overflow-hidden rounded-[1.35rem] border border-teal-900/10 bg-white/70 p-5"
                >
                  <h3>{plan.label}</h3>
                  <p>{PUBLIC_PLAN_TAGLINES[toPublicPlanId(plan.id)]}</p>
                  <p className="tp-plan-price">
                    {plan.id === "PROFESSIONAL" ? <><ProfessionalPrice /> / ay</> : "Ücretsiz"}
                  </p>
                  <ul>
                    {PLAN_FEATURES[plan.id].map((feature) => (
                      <li key={feature}><Check size={16} aria-hidden />{feature}</li>
                    ))}
                  </ul>
                  {plan.id === "PROFESSIONAL" && (
                    <p>{PROFESSIONAL_WORKSPACE_NOTE}</p>
                  )}
                  <div className="mt-auto pt-6">
                    {isCurrent ? (
                      <p
                        data-testid="plan-card-current"
                        className="flex w-full items-center justify-center gap-2 rounded-full border border-teal-900/12 px-4 py-3.5 text-sm font-medium text-teal-950/75"
                      >
                        Mevcut planınız
                        <Check className="h-4 w-4" />
                      </p>
                    ) : plan.id === "STANDARD" && !canSelectPlan(plan.id) ? null : (
                      <>
                        <button
                          type="button"
                          data-testid="plan-card-cta"
                          disabled={
                            !canSelectPlan(plan.id) || loadingKey === plan.id
                          }
                          onClick={() => {
                            if (!canSelectPlan(plan.id)) return;
                            if (checkoutAvailable && isSelfServeCheckoutPlan(plan.id)) {
                              void startCheckout(plan.id as PlanTierId);
                              return;
                            }
                            void runAction(plan.id, {
                              action: "upgrade",
                              planTier: plan.id as PlanTierId,
                            });
                          }}
                          className="tp-plan-action"
                        >
                          {loadingKey === plan.id ? (
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                          ) : (
                            planButtonLabel(plan.id)
                          )}
                        </button>
                        {planBlockedReason(plan.id) ? (
                          <p
                            data-testid="plan-card-blocked-reason"
                            className="mt-2 text-center text-xs leading-5 text-teal-950/75"
                          >
                            {planBlockedReason(plan.id)}
                          </p>
                        ) : null}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </details>
      {pro && <div className="tp-plan-cancellation">{cancellationLink}</div>}
      <div id="iyzipay-checkout-form" className="responsive" />
      <details className="tp-plan-fold tp-plan-entitlements">
        <summary>Planınızdaki özellikler<ChevronDown size={18} aria-hidden /></summary>
        <div className="mt-6 space-y-6">
          {activeFeatureKeys.length === 0 ? (
            <p className="rounded-[16px] bg-[#f6f6f2] p-4 text-sm text-teal-950/75">
              Bireysel planda talep oluşturma, ayda {PLAN_DEFINITIONS.STANDARD.monthlyOfferQuota} teklif, keşif ve temel
              Analiz açıktır. Radar, Teklif Zekâsı, Fırsatlar ve Takiplerim
              Profesyonel ile açılır.
            </p>
          ) : (
            DETAIL_GROUPS.map((group) => {
              const groupKeys = group.keys.filter((key) => activeFeatureKeys.includes(key));
              if (groupKeys.length === 0) return null;
              const sectionInfo = SECTION_INFO[group.id];
              return (
                <div key={group.id}>
                  <div className="mb-2 flex items-center gap-2">
                    <h4>{group.title}</h4>
                    {sectionInfo ? (
                      <FeatureInfoTooltip
                        label={sectionInfo.label}
                        description={sectionInfo.description}
                      />
                    ) : null}
                  </div>
                  <ul className="divide-y divide-teal-900/8 rounded-[14px] border border-teal-900/8 bg-[#f8fbfa]/70 px-3">
                    {groupKeys.map((key) => {
                      const meta = FEATURE_META[key];
                      const presentation = PRO_FEATURE_PRESENTATION[key];
                      const visual = getFeatureVisual(key);
                      const href = visual.href ?? meta.surface ?? ((key === "smart_matching" || key === "competition_signals") ? "/panel/firsatlar" : undefined);
                      return (
                        <li key={key} className={`group/feature relative flex min-h-[60px] items-center gap-3 py-2.5 transition ${href ? "cursor-pointer" : ""}`}>
                          {href && <Link href={href} aria-label={`${planFeatureLabel(key)} aç`} className="absolute inset-0 z-0 rounded-[12px] transition hover:bg-white/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/35" />}
                          <span className="pointer-events-none relative z-10 min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13px] font-normal text-[#102522]">{planFeatureLabel(key)}</span>
                              <span className="pointer-events-auto relative z-20">
                                <FeatureInfoTooltip
                                  feature={key}
                                  label={planFeatureLabel(key)}
                                  description={planFeatureTooltipDescription(
                                    key,
                                    entitlements.subject.type,
                                  )}
                                />
                              </span>
                            </span>
                            <span className="mt-0.5 block text-[13px] leading-5 text-teal-950/75">{presentation?.description ?? meta.description}</span>
                          </span>
                          {href && <span className="pointer-events-none relative z-10 shrink-0 text-xs font-normal text-teal-900/85 opacity-80 transition group-hover/feature:translate-x-0.5 group-hover/feature:opacity-100">{presentation?.actionLabel ?? visual.cta ?? "Aç →"}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </div>
        <p className="mt-5 text-sm leading-6 text-teal-950/70">
          {entitlements.subject.type === "company" ? (
            <>
              <Link href="/panel/firma" className="font-normal text-teal-800 underline underline-offset-2">Firma profili</Link>
              {" · "}
              <Link href="/panel/envanter" className="font-normal text-teal-800 underline underline-offset-2">
                {entitlements.features.hidden_inventory ? "Gizli Envanteri aç" : "Gizli Envanteri incele"}
              </Link>
            </>
          ) : (
            <>Profesyonel üyelikle <Link href="/panel/firma/yeni" className="font-normal text-teal-800 underline underline-offset-2">firma çalışma alanı açabilirsiniz</Link>.</>
          )}{" "}
          Gizli Envanter ayrı ücretli bir firma eklentisidir.
        </p>
      </details>
      <ProfessionalGuide features={entitlements.features} panel />
    </div>
  );
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Istanbul",
  }).format(new Date(iso));
}
