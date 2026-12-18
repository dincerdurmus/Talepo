import { ProfessionalPrice } from "@/components/pricing/ProfessionalPrice";
import { ArrowUpRight, Check } from "lucide-react";

import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS, MAIRA_TRIALS } from "@/lib/maira/credits";
import { featuresForPlan } from "@/lib/membership/entitlements";
import { PLAN_DEFINITIONS, type PlanDefinition } from "@/lib/membership/plans";
import {
  WORKSPACE_ANALYSIS_SEATS,
  WORKSPACE_MEMBER_SEATS,
  WORKSPACE_OWNER_SEATS,
} from "@/lib/membership/seat-policy";
import type { EntitlementDTO } from "@/lib/membership/serialize";

const { STANDARD, PROFESSIONAL } = PLAN_DEFINITIONS;
const standardFeatures = featuresForPlan(STANDARD.id);
const proFeatures = featuresForPlan(PROFESSIONAL.id);
const tools = [
  ["Takiplerim", "saved_searches"],
  ["Fırsatlar", "hot_opportunities"],
  ["Talepo Radar", "talepo_radar"],
  ["Teklif Zekâsı", "professional_analytics"],
] as const;

function monthlyPrice(plan: PlanDefinition) {
  return plan.id === "PROFESSIONAL" ? <ProfessionalPrice /> : "Ücretsiz";
}

function monthlyQuota(plan: PlanDefinition) {
  return plan.monthlyOfferQuota === null ? "Sınırsız" : `Ayda ${plan.monthlyOfferQuota}`;
}

function QuotaMeter({ quota }: { quota: EntitlementDTO["quota"] }) {
  const { limit, used } = quota;
  if (!limit || quota.isUnlimited) return null;
  return (
    <span className="tp-plan-meter" aria-hidden>
      {Array.from({ length: limit }, (_, index) => (
        <span key={index} data-remaining={index < limit - used} />
      ))}
    </span>
  );
}

export function PlanSummary({
  entitlements,
  endDate,
}: {
  entitlements: EntitlementDTO;
  endDate?: string;
}) {
  const { quota, planLabel } = entitlements;
  const unlimited = quota.isUnlimited || quota.remaining === null;
  return (
    <section className="tp-plan-summary" aria-label="Mevcut plan">
      <div>
        <p>Mevcut plan</p>
        <h2>{planLabel}</h2>
      </div>
      {unlimited ? (
        <>
          <div className="tp-plan-quota">
            <p>Teklif hakkı</p>
            <span>Sınırsız<span className="tp-plan-mobile"> teklif</span></span>
          </div>
          {endDate && (
            <div className="tp-plan-end">
              <p>Dönem sonu</p>
              <span>{endDate}</span>
            </div>
          )}
          <div className="tp-plan-wide">
            <p>Aylık liste fiyatı</p>
            <span>{monthlyPrice(PROFESSIONAL)}</span>
          </div>
        </>
      ) : (
        <>
          <div className="tp-plan-wide">
            <p>Bu ay kullanılan</p>
            <span>{quota.used} / {quota.limit} teklif</span>
          </div>
          <div className="tp-plan-quota tp-plan-quota-limited">
            <p>Kalan hak</p>
            <span>
              {quota.remaining} teklif<span className="tp-plan-mobile"> hakkınız kaldı</span>
            </span>
            <QuotaMeter quota={quota} />
          </div>
        </>
      )}
      {quota.bonusCredits > 0 && (
        <small>Ek teklif hakkı{unlimited ? "" : " (toplama dâhil)"} · {quota.bonusCredits}</small>
      )}
    </section>
  );
}

function Availability({ enabled, locked }: { enabled: boolean; locked?: boolean }) {
  if (enabled) return <><Check aria-hidden /><span className="sr-only">Dâhil</span></>;
  if (locked) return "Kilitli";
  return <><span aria-hidden>—</span><span className="sr-only">Dâhil değil</span></>;
}

export function PlanComparison({ company }: { company: boolean }) {
  return (
    <section className="tp-plan-comparison">
      <div className="tp-plan-heading">
        <h2 id="plan-karsilastirma">Planları karşılaştır</h2>
        <a href="#profesyonel-rehber">
          <span className="tp-plan-mobile">Pro rehberi</span>
          <span className="tp-plan-wide">Profesyonel araçları keşfet <ArrowUpRight size={17} aria-hidden /></span>
        </a>
      </div>
      <table aria-labelledby="plan-karsilastirma">
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Özellik</span></th>
            <th scope="col">{STANDARD.label}</th>
            <th scope="col">{PROFESSIONAL.label}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Aylık ücret</th>
            <td>{monthlyPrice(STANDARD)}</td>
            <td><ProfessionalPrice showSource /></td>
          </tr>
          <tr>
            <th scope="row">Teklif hakkı</th>
            <td>{monthlyQuota(STANDARD)}</td>
            <td>{monthlyQuota(PROFESSIONAL)}</td>
          </tr>
          <tr>
            <th scope="row">Maira</th>
            <td>Ücretsiz deneme</td>
            <td>Ayda {MAIRA_MONTHLY_CREDITS.toLocaleString("tr-TR")} kredi</td>
          </tr>
          <tr>
            <th scope="row">Maira danışmanlığı</th>
            <td>İlk {MAIRA_TRIALS.request} ücretsiz, sonra {MAIRA_COSTS.request} kredi</td>
            <td>{MAIRA_COSTS.request} kredi / danışmanlık</td>
          </tr>
          <tr>
            <th scope="row">Teklif karşılaştırma</th>
            <td>Ücretsiz</td>
            <td>Ücretsiz</td>
          </tr>
          <tr>
            <th scope="row">Maira ile ayrıntılı karşılaştırma</th>
            <td>{MAIRA_COSTS.offer_compare} kredi</td>
            <td>{MAIRA_COSTS.offer_compare} kredi</td>
          </tr>
          <tr>
            <th scope="row">Maira ile görsel üretimi</th>
            <td><Availability enabled={false} /></td>
            <td>{MAIRA_COSTS.illustration} kredi / görsel</td>
          </tr>
          <tr>
            <th scope="row">Analiz</th>
            <td>Temel</td>
            <td>Gelişmiş</td>
          </tr>
          {tools.map(([title, key]) => (
            <tr key={key}>
              <th scope="row">{title}</th>
              <td><Availability enabled={standardFeatures[key]} locked={key === "professional_analytics"} /></td>
              <td><Availability enabled={proFeatures[key]} /></td>
            </tr>
          ))}
          {company && (
            <tr className="tp-plan-wide">
              <th scope="row">Firma ekibi</th>
              <td><Availability enabled={false} /></td>
              <td>{WORKSPACE_OWNER_SEATS} sahip, {WORKSPACE_MEMBER_SEATS} üye, {WORKSPACE_ANALYSIS_SEATS} analist</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
