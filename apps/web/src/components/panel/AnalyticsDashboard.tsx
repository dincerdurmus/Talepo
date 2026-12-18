"use client";

import Link from "next/link";
import { MairaCharacter } from "@/components/request/talep/MairaCharacter";
import styles from "./AnalyticsDashboard.module.css";
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  BarChart3,
  Clock,
  FileText,
  Inbox,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  CircleCheck,
  Send,
  Sparkles,
  Target,
} from "lucide-react";

import {
  formatMoneyAmount,
  formatRelativePriceDelta,
  formatWinRateValue,
} from "@/lib/monetization/performance-metrics";
import type {
  CommercialPerformanceMetrics,
  WorkspacePerformanceMetrics,
} from "@/lib/monetization/types";
import {
  ANALYSIS_ROLE_TABS,
  type AnalysisNextStep,
  analysisWorkspaceCopy,
  buyerFlowSteps,
  displayEmptyMetric,
  resolveAnalysisNextStep,
  sellerFlowSteps,
  type AnalysisFlowStep,
  type AnalysisRoleView,
} from "@/lib/panel/analysis-signal";

type RangeDays = 7 | 30 | 90;

function rangeDates(days: RangeDays) {
  const to = new Date();
  const from = new Date(Date.now() - days * 86400000);
  return { from: from.toISOString(), to: to.toISOString() };
}

function MetricCard({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string | null;
  icon: ReactNode;
}) {
  return (
    <div className={styles.metric}>
      <p>{label}</p>
      <div><strong>{displayEmptyMetric(value)}</strong><span aria-hidden>{icon}</span></div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function EmptyAction({
  title,
  body,
  href,
  cta,
}: {
  title: string;
  body: string;
  href: string;
  cta: string;
}) {
  return (
    <div className={styles.empty}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      <p>{body}</p>
      <Link href={href}>{cta} <ArrowRight size={16} /></Link>
    </div>
  );
}

function ProfessionalChamber({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.pro}>
      <div className={styles.proHead}>
        <div><ChartNoAxesCombined size={18} /> Profesyonel</div>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <p>{description}</p>
      </div>
      {children}
    </section>
  );
}


function completionRateDisplay(
  advanced: CommercialPerformanceMetrics,
  submitted: number,
): string {
  return formatWinRateValue({
    accepted: advanced.completedFromSubmittedCohort,
    submitted,
    winRate: advanced.completionRate,
    winRatePresentation: advanced.completionRatePresentation,
  });
}

function FlowChart({
  title,
  summary,
  steps,
}: {
  title: string;
  summary: string;
  steps: AnalysisFlowStep[];
}) {
  const max = Math.max(...steps.map((step) => step.value), 1);
  const empty = steps.every((step) => step.value === 0);
  if (empty) return null;

  return (
    <section className={styles.flow}>
      <h3 className="text-base font-semibold text-[#0f1f1d]">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-[#4b6863]">{summary}</p>
      <ul className="mt-4 space-y-3">
        {steps.map((step) => (
          <li key={step.key}>
            <Link
              href={step.href}
              className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40"
            >
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-medium text-[#0f1f1d]">{step.label}</span>
                <span className="tabular-nums text-[#0f1f1d]/70">{step.value}</span>
              </div>
              <div
                className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#0f1f1d]/6"
                aria-hidden
              >
                <div
                  className="h-full rounded-full bg-[#0f766e]"
                  style={{ width: `${(step.value / max) * 100}%` }}
                />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProfessionalLockedSection() {
  return (
    <ProfessionalChamber
      title="Profesyonel ile Ticari Performans Zekâsı"
      description="Tamamlanan ticaret hacmini, pazarlık sonuçlarını ve hangi kategorilerden iş aldığınızı görün."
    >
      <Link className={styles.link} href="/panel/plan">
        Profesyonel ile aç <ArrowRight size={17} />
      </Link>
    </ProfessionalChamber>
  );
}


function ProfessionalCommerceSection({
  advanced,
  submitted,
  accepted,
  rangeDays,
}: {
  advanced: CommercialPerformanceMetrics;
  submitted: number;
  accepted: number;
  rangeDays: RangeDays;
}) {
  const hasOffers = submitted > 0;
  const hasCompleted = advanced.completedDeals > 0;
  const eligibleCategories = advanced.categories.filter(
    (row) => row.submitted > 0,
  );
  const showCategoryTable = eligibleCategories.some(
    (row) => row.rankEligible || row.submitted >= 3,
  );
  return (
    <ProfessionalChamber
      title="Ticari performans"
      description={`Kazanma oranı son ${rangeDays} günde gönderilen tekliflere, ticaret hacmi ise bu dönemde tamamlanan işlemlere dayanır. İki değer her zaman aynı teklif grubunu temel almaz.`}
    >
      {!hasOffers ? (
        <EmptyAction
          title="İlk teklifinizi verin"
          body="Gönderilen teklifler oluştukça ticari performans özeti burada görünür."
          href="/panel/talepler"
          cta="Talepler"
        />
      ) : null}

      {hasOffers && accepted === 0 ? (
        <EmptyAction
          title="Henüz kabul edilen teklifiniz yok"
          body="Açık talepleri inceleyip yeni teklifler verebilirsiniz."
          href="/panel/talepler"
          cta="Talepler"
        />
      ) : null}

      {hasOffers && accepted > 0 && !hasCompleted ? (
        <EmptyAction
          title="Tamamlanan işlem bekleniyor"
          body="Tamamlanan işlemler oluştukça ticaret hacminiz burada görünür."
          href="/panel/teklifler"
          cta="Tekliflerim"
        />
      ) : null}

      <div className={styles.commerceStats}>
        <MetricCard
          label="Tamamlanan işlem"
          value={advanced.completedDeals}
          hint="İki tarafın da onayladığı işlemler"
          icon={<Target className="h-4 w-4" />}
        />
        <MetricCard
          label="Tamamlanma oranı"
          value={completionRateDisplay(advanced, submitted)}
          hint={`Dönemde gönderilenlerden tamamlanan ${advanced.completedFromSubmittedCohort} / ${submitted}`}
          icon={<BarChart3 className="h-4 w-4" />}
        />
        {advanced.mixedCurrency ? (
          <MetricCard
            label="Gerçekleşen ticaret hacmi"
            value="Karışık"
            hint="Birden fazla para birimi var. Tutarlar ayrı gösterilir."
            icon={<BarChart3 className="h-4 w-4" />}
          />
        ) : (
          <MetricCard
            label="Gerçekleşen ticaret hacmi"
            value={
              advanced.primaryVolume
                ? formatMoneyAmount(
                    advanced.primaryVolume.totalAgreedAmount,
                    advanced.primaryVolume.currency,
                  )
                : "Veri yok"
            }
            hint={
              hasCompleted
                ? "Tamamlanan işlemlerin toplam anlaşma tutarı"
                : "Tamamlanan işlem yok"
            }
            icon={<BarChart3 className="h-4 w-4" />}
          />
        )}
        <MetricCard
          label="Ort. anlaşma tutarı"
          value={
            advanced.primaryVolume?.averageAgreedAmount != null
              ? formatMoneyAmount(
                  advanced.primaryVolume.averageAgreedAmount,
                  advanced.primaryVolume.currency,
                )
              : "Veri yok"
          }
          hint={
            advanced.mixedCurrency
              ? "Para birimleri ayrı listelenir"
              : "Tamamlanan işlemlerin ortalama anlaşma tutarı"
          }
          icon={<Target className="h-4 w-4" />}
        />
        <MetricCard
          label="Doğrudan kabul"
          value={advanced.directCompleted}
          hint="Pazarlıksız tamamlanan işlem"
          icon={<FileText className="h-4 w-4" />}
        />
        <MetricCard
          label="Pazarlıklı tamamlanan"
          value={advanced.negotiatedCompleted}
          hint="Kabul edilmiş karşı teklif içeren"
          icon={<FileText className="h-4 w-4" />}
        />
        <MetricCard
          label="İlk teklif → anlaşma farkı"
          value={
            formatRelativePriceDelta(advanced.negotiationPriceDelta) ??
            "Veri yok"
          }
          hint={
            advanced.negotiationPriceDeltaSample > 0
              ? `Pazarlıklı tamamlanan ${advanced.negotiationPriceDeltaSample} işlem ortalaması`
              : "Pazarlıklı tamamlanan işlem yok"
          }
          icon={<Target className="h-4 w-4" />}
        />
      </div>

      {advanced.mixedCurrency && advanced.volumesByCurrency.length > 0 ? (
        <div className="rounded-2xl border border-[#0f1f1d]/8 bg-white p-4">
          <h3 className="text-sm font-semibold text-[#0f1f1d]">
            Para birimine göre hacim
          </h3>
          <p className="mt-1 text-xs text-[#4b6863]">
            Her para birimi kendi tutarıyla gösterilir.
          </p>
          <ul className="mt-3 space-y-2">
            {advanced.volumesByCurrency.map((row) => (
              <li
                key={row.currency}
                className="flex items-center justify-between text-sm text-[#0f1f1d]"
              >
                <span>
                  {row.currency} · {row.dealCount} işlem
                </span>
                <span className="font-semibold tabular-nums">
                  {formatMoneyAmount(row.totalAgreedAmount, row.currency)}
                  {row.averageAgreedAmount != null
                    ? ` · ort. ${formatMoneyAmount(row.averageAgreedAmount, row.currency)}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {advanced.insights.length > 0 ? (
        <div className="rounded-2xl border border-[#0f1f1d]/8 bg-[#f7faf9] p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#0f766e]" />
            <h3 className="text-base font-semibold text-[#0f1f1d]">
              Talepo İçgörüleri
            </h3>
          </div>
          <ul className="mt-3 space-y-2">
            {advanced.insights.map((insight) => (
              <li
                key={insight.id}
                className="rounded-xl border border-[#0f1f1d]/6 bg-white px-3 py-2.5 text-sm leading-6 text-[#0f1f1d]/80"
              >
                {insight.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-[#0f1f1d]">
            Teklif Zekâsı etkisi
          </h3>
          <p className="mt-1 text-xs text-[#4b6863]">
            Yalnızca Teklif Zekâsı sonuçlarını görüntülediğiniz teklifler sayılır.
            Bu sayılar, teklifin neden kabul edildiğini göstermez.
          </p>
        </div>
        {advanced.intelligenceAssistance.exposedOffers === 0 ? (
          <p className="text-sm text-[#4b6863]">
            Bu dönemde görüntülenen Teklif Zekâsı kaydı yok.
          </p>
        ) : (
          <div className="rounded-2xl border border-[#0f1f1d]/8 bg-white p-4">
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div>
                <dt className="text-[10px] uppercase text-[#4b6863]">
                  Görüntülenen teklif
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                  {advanced.intelligenceAssistance.exposedOffers}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-[#4b6863]">
                  Kabul
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                  {advanced.intelligenceAssistance.accepted}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase text-[#4b6863]">
                  Tamamlanan
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                  {advanced.intelligenceAssistance.completed}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-[#4b6863]">
              Kazanma:{" "}
              {displayEmptyMetric(
                formatWinRateValue({
                  accepted: advanced.intelligenceAssistance.accepted,
                  submitted: advanced.intelligenceAssistance.exposedOffers,
                  winRate: advanced.intelligenceAssistance.winRate,
                  winRatePresentation:
                    advanced.intelligenceAssistance.winRatePresentation,
                }),
              )}
            </p>
            {advanced.intelligenceAssistance.primaryVolume ? (
              <p className="mt-1 text-xs text-[#4b6863]">
                Bu tekliflerden başlayan tamamlanmış işlemler:{" "}
                {formatMoneyAmount(
                  advanced.intelligenceAssistance.primaryVolume
                    .totalAgreedAmount,
                  advanced.intelligenceAssistance.primaryVolume.currency,
                )}
              </p>
            ) : advanced.intelligenceAssistance.mixedCurrency ? (
              <p className="mt-1 text-xs text-[#4b6863]">
                Birden fazla para birimi. Tek toplam yok.
              </p>
            ) : null}
            <p className="mt-2 text-[11px] text-[#4b6863]">
              Diğer tekliflerle karşılaştırma bu sürümde yok.
            </p>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-[#0f1f1d]">
            Talepo sana nereden iş getiriyor?
          </h3>
          <p className="mt-1 text-xs text-[#4b6863]">
            Teklif verirken talebi nerede bulduğunuz kaydedildiyse bu bölümde gösterilir.
          </p>
        </div>
        {advanced.sourcePerformance.length === 0 ? (
          <p className="text-sm text-[#4b6863]">
            Henüz yeterli kaynak verisi yok. Radar, Takiplerim, Fırsatlar veya
            Talepler üzerinden teklif verdikçe burada görünür.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {advanced.sourcePerformance.map((row) => (
              <div
                key={row.source}
                className="rounded-2xl border border-[#0f1f1d]/8 bg-white p-4"
              >
                <p className="text-sm font-semibold text-[#0f1f1d]">{row.label}</p>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <dt className="text-[10px] uppercase text-[#4b6863]">
                      Teklif
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                      {row.submitted}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase text-[#4b6863]">
                      Kabul
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                      {row.accepted}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase text-[#4b6863]">
                      Tamamlanan
                    </dt>
                    <dd className="mt-1 text-lg font-semibold tabular-nums text-[#0f1f1d]">
                      {row.completed}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-xs text-[#4b6863]">
                  Kazanma:{" "}
                  {displayEmptyMetric(
                    formatWinRateValue({
                      accepted: row.accepted,
                      submitted: row.submitted,
                      winRate: row.winRate,
                      winRatePresentation: row.winRatePresentation,
                    }),
                  )}
                </p>
                {row.primaryVolume ? (
                  <p className="mt-1 text-xs text-[#4b6863]">
                    Bu kaynaktan başlayan tamamlanmış işlemler:{" "}
                    {formatMoneyAmount(
                      row.primaryVolume.totalAgreedAmount,
                      row.primaryVolume.currency,
                    )}
                  </p>
                ) : row.mixedCurrency ? (
                  <p className="mt-1 text-xs text-[#4b6863]">
                    Birden fazla para birimi. Tek toplam yok.
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-base font-semibold text-[#0f1f1d]">
          Kategori performansı
        </h3>
        {!showCategoryTable ? (
          <p className="text-sm text-[#4b6863]">
            Daha fazla işlem verisi oluştuğunda kategori karşılaştırması açılır.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#0f1f1d]/8 bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-[#0f1f1d]/8 text-xs uppercase tracking-wide text-[#4b6863]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Kategori</th>
                  <th className="px-4 py-3 font-semibold">Teklif</th>
                  <th className="px-4 py-3 font-semibold">Kabul</th>
                  <th className="px-4 py-3 font-semibold">Tamamlanan</th>
                  <th className="px-4 py-3 font-semibold">Kazanma</th>
                </tr>
              </thead>
              <tbody>
                {eligibleCategories.slice(0, 5).map((row) => (
                  <tr
                    key={row.categoryId}
                    className="border-b border-[#0f1f1d]/5 last:border-0"
                  >
                    <td className="px-4 py-3 font-medium text-[#0f1f1d]">
                      {row.categoryName}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{row.submitted}</td>
                    <td className="px-4 py-3 tabular-nums">{row.accepted}</td>
                    <td className="px-4 py-3 tabular-nums">{row.completed}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {displayEmptyMetric(
                        formatWinRateValue({
                          accepted: row.accepted,
                          submitted: row.submitted,
                          winRate: row.winRate,
                          winRatePresentation: row.winRatePresentation,
                        }),
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[#0f1f1d]/8 bg-white p-4">
        <h3 className="text-sm font-semibold text-[#0f1f1d]">
          Güven özeti
        </h3>
        <p className="mt-1 text-xs text-[#4b6863]">
          Tüm zamanlardaki tamamlanan işlemler ve görünür değerlendirmeler.
        </p>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase text-[#4b6863]">
              Tamamlanan işlem
            </dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-[#0f1f1d]">
              {advanced.trust.completedTransactions}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase text-[#4b6863]">
              Görünür değerlendirme
            </dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-[#0f1f1d]">
              {advanced.trust.reviewCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase text-[#4b6863]">Ortalama puan</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-[#0f1f1d]">
              {advanced.trust.averageRating != null
                ? advanced.trust.averageRating.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })
                : "Veri yok"}
            </dd>
          </div>
        </dl>
      </div>
    </ProfessionalChamber>
  );
}

function MairaTip({ tip }: { tip: AnalysisNextStep }) {
  return (
    <aside className={styles.advice} aria-label="Maira önerisi">
      <div><MairaCharacter animated={false} shadow={false} mood="merhaba" /> Maira</div>
      <h3>{tip.title}</h3>
      <p>{tip.body}</p>
      <Link href={tip.href}>{tip.cta} <ArrowRight size={17} /></Link>
    </aside>
  );
}

function OfferTimelineChart({
  buckets,
  offers,
}: {
  buckets: NonNullable<WorkspacePerformanceMetrics["timeline"]>;
  offers: WorkspacePerformanceMetrics["offers"];
}) {
  const fillId = useId();
  const max = Math.max(1, ...buckets.map((b) => b.submitted));
  const peak = max > 1 ? Math.ceil(max / 2) * 2 : 1;
  const x = (index: number) => 4 + (index * 312) / (buckets.length - 1);
  const y = (value: number) => 132 - (value * 128) / peak;
  function series(key: "submitted" | "accepted") {
    return buckets.map((bucket, index) => {
      if (index === 0) return `M${x(index)} ${y(bucket[key])}`;
      const mid = (x(index - 1) + x(index)) / 2;
      return `C${mid} ${y(buckets[index - 1][key])} ${mid} ${y(bucket[key])} ${x(index)} ${y(bucket[key])}`;
    }).join(" ");
  }
  const sent = series("submitted");
  const labels = new Set([0, Math.round((buckets.length - 1) / 3), Math.round((buckets.length - 1) * 2 / 3), buckets.length - 1]);
  return (
    <section className={styles.trend} aria-label="Teklif akışı">
      <div className={styles.totals}>
        <div><span>Gönderilen teklif</span><strong>{offers.submitted}</strong></div>
        <div><span>Kabul edilen</span><strong>{offers.accepted}</strong></div>
      </div>
      <div className={styles.plot} aria-hidden>
        <div><span>{peak}</span>{peak > 1 && <span>{peak / 2}</span>}<span>0</span></div>
        <svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 320 136">
          <defs>
            <linearGradient id={fillId} x1="0%" x2="0%" y1="0%" y2="100%">
              <stop stopColor="#5dfad2" stopOpacity=".44" />
              <stop offset="1" stopColor="#5dfad2" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[4, 36, 68, 100, 132].map((line) => (
            <path key={line} d={`M2 ${line}h316`} stroke="#ffffff2b" strokeDasharray="3 3" />
          ))}
          <path d={`${sent}L316 132H4Z`} fill={`url(#${fillId})`} />
          <path d={sent} fill="none" stroke="#81f5d8" strokeWidth="2.75" vectorEffect="non-scaling-stroke" />
          <path d={series("accepted")} fill="none" stroke="#ffcf92" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className={styles.axis} aria-hidden>
        {buckets.map((b, i) => labels.has(i) && <span key={b.from} style={{ left: `${(i * 100) / (buckets.length - 1)}%` }}>{b.label.replace(" haftası", "")}</span>)}
      </div>
      <div className={styles.rate}>
        <span>Kazanma oranı</span>
        <strong>{formatWinRateValue(offers)}</strong>
      </div>
      <details className={styles.intervals}>
        <summary>Dönem ayrıntıları</summary>
        <table>
          <caption className="sr-only">Teklif akışı</caption>
          <thead><tr><th scope="col">Dönem</th><th scope="col">Gönderilen</th><th scope="col">Kabul</th></tr></thead>
          <tbody>
            {buckets.map((b) => (
              <tr key={b.from}><th scope="row">{b.label}</th><td>{b.submitted}</td><td>{b.accepted}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function AnalysisSummary({ metrics, role, advanced, range }: {
  metrics: WorkspacePerformanceMetrics;
  role: AnalysisRoleView;
  advanced: CommercialPerformanceMetrics | null;
  range: RangeDays;
}) {
  const { offers, requests, timeline } = metrics;
  const tip = resolveAnalysisNextStep(metrics, role, range);
  const buyer = role === "buyer";
  const seller = role === "seller";
  const company = metrics.scope === "company";
  const showOffers = !buyer && offers.submitted > 0;
  const showRequests = !seller && !company && requests && requests.published > 0;
  const hasTimeline = showOffers && timeline && timeline.length > 1 &&
    timeline.reduce((sum, b) => sum + b.submitted, 0) === offers.submitted &&
    timeline.reduce((sum, b) => sum + b.accepted, 0) === offers.accepted;
  const buyerFlow = buyerFlowSteps(metrics);
  const sellerFlow = sellerFlowSteps(metrics, advanced?.negotiatedCompleted);

  if (!showOffers && !showRequests) {
    return (
      <div className={styles.split}>
        {!company && !seller && (
          <EmptyAction
            title="Bu dönemde yayımlanmış talebiniz yok"
            body="Talep yayımladığınızda kaç teklif aldığınızı burada görebilirsiniz."
            href="/talep"
            cta="Talep oluştur"
          />
        )}
        {!buyer && (
          <EmptyAction
            title="Bu dönemde gönderilmiş teklif yok"
            body="Teklif verdiğinizde gönderim ve kabul sayılarınız burada görünür."
            href="/panel/talepler"
            cta="Talepleri keşfet"
          />
        )}
      </div>
    );
  }

  return (
    <section className={styles.summary} aria-label={buyer ? "Talep performansı" : company ? "Şirket teklif performansı" : "Teklif performansı"}>
      <div className={styles.stats}>
        {!company && requests && !seller && (
          <MetricCard label="Yayımlanan talep" value={requests.published} icon={<FileText />} />
        )}
        {!buyer && (
          <>
            <MetricCard label="Gönderilen teklif" value={offers.submitted} icon={<Send />} />
            {(company || seller) && <MetricCard label="Kabul edilen" value={offers.accepted} icon={<CircleCheck />} />}
            <MetricCard label="Kazanma oranı" value={formatWinRateValue(offers)} icon={
              offers.winRatePresentation === "percent" && offers.winRate != null
                ? <svg viewBox="0 0 36 36" className={styles.ring}>
                    <circle cx="18" cy="18" r="15" stroke="#dfede8" />
                    <circle cx="18" cy="18" r="15" pathLength="100" strokeDasharray={`${offers.winRate * 100} 100`} />
                  </svg>
                : <Target />
            } />
          </>
        )}
        {buyer && requests && (
          <>
            <MetricCard label="Aktif talep" value={requests.active} icon={<Target />} />
            <MetricCard label="Teklif alan" value={requests.withOffers} icon={<Inbox />} />
          </>
        )}
        {!company && !seller && requests ? (
          <MetricCard label="Teklif almayan" value={requests.withoutOffers} icon={<Clock className={styles.wait} />} />
        ) : (
          <MetricCard label="Yanıt bekleyen" value={offers.pending} icon={<Clock className={styles.wait} />} />
        )}
      </div>
      <div className={styles.split}>
        {hasTimeline ? (
          <OfferTimelineChart buckets={timeline} offers={offers} />
        ) : showRequests && buyerFlow ? (
          <FlowChart title="Alıcı süreci" summary="Yayımladığınız talepler, aldığınız teklifler ve kabul sayısı." steps={buyerFlow} />
        ) : (
          <FlowChart title="Satıcı süreci" summary="Gönderilen teklifler ve tamamlanan işlemler." steps={sellerFlow} />
        )}
        <div className={styles.side}>
          {tip && <MairaTip tip={tip} />}
          {showRequests && requests ? (
            <section className={styles.list}>
              <h3 className={styles.sectionTitle}>Taleplerim</h3>
              <dl>
                <div><dt>Alınan teklif</dt><dd>{requests.totalOffersReceived}</dd></div>
                {!buyer && <div><dt>Teklif alan talep</dt><dd>{requests.withOffers}</dd></div>}
                <div><dt>Talep başına teklif</dt><dd>{requests.averageOffersPerRequest?.toLocaleString("tr-TR") ?? "Veri yok"}</dd></div>
                <div><dt>Kabul ile sonuçlanan</dt><dd>{requests.acceptedOutcome}</dd></div>
              </dl>
              <Link className={styles.link} href="/panel/taleplerim">Tüm taleplerim <ArrowRight size={16} /></Link>
            </section>
          ) : (
            <section className={styles.list}>
              <h3 className={styles.sectionTitle}>{company ? "Firma teklifleri" : "Tekliflerim"}</h3>
              <dl>
                <div><dt>Tamamlanan işlemler</dt><dd>{offers.completedTransactions}</dd></div>
                <div><dt>Reddedilen</dt><dd>{offers.rejected}</dd></div>
                <div><dt>Süresi dolan veya geri çekilen</dt><dd>{offers.unsuccessful}</dd></div>
                {offers.averageOfferLatencyHours != null && <div><dt>Ort. teklif verme süresi</dt><dd>{offers.averageOfferLatencyHours.toLocaleString("tr-TR")} sa</dd></div>}
              </dl>
              <Link className={styles.link} href="/panel/teklifler">Teklifleri incele <ArrowRight size={16} /></Link>
            </section>
          )}
        </div>
      </div>
      {seller && hasTimeline && <FlowChart title="Satıcı süreci" summary="Gönderilen teklifler ve tamamlanan işlemler." steps={sellerFlow} />}
    </section>
  );
}


export function AnalyticsDashboard({
  planLabel,
  workspaceKind,
  children,
}: {
  planLabel: string;
  workspaceKind: "user" | "company";
  children?: ReactNode;
}) {
  const [range, setRange] = useState<RangeDays>(30);
  const [role, setRole] = useState<AnalysisRoleView>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<WorkspacePerformanceMetrics | null>(
    null,
  );
  const [advanced, setAdvanced] = useState<CommercialPerformanceMetrics | null>(
    null,
  );
  const [advancedAvailable, setAdvancedAvailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const tabsId = useId();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const { from, to } = rangeDates(range);

    async function load() {
      try {
        const response = await fetch(
          `/api/monetization/analytics?type=performance&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
          { cache: "no-store", signal },
        );
        const data = (await response.json()) as {
          metrics?: WorkspacePerformanceMetrics;
          advanced?: CommercialPerformanceMetrics | null;
          advancedAvailable?: boolean;
          message?: string;
        };
        if (signal.aborted) return;
        if (!response.ok || !data.metrics) throw new Error(data.message ?? "Analiz alınamadı.");
        setMetrics(data.metrics);
        setAdvancedAvailable(Boolean(data.advancedAvailable));
        setAdvanced(data.advancedAvailable ? (data.advanced ?? null) : null);
      } catch {
        if (!signal.aborted) {
          setError("Analiz şu anda yüklenemiyor.");
          setMetrics(null);
          setAdvanced(null);
          setAdvancedAvailable(false);
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [range, retry]);

  const isCompany = metrics?.scope === "company" || workspaceKind === "company";
  const workspaceLabel = analysisWorkspaceCopy({
    kind: isCompany ? "company" : "user",
    companyName: metrics?.companyName ?? null,
  });
  const visibleTabs = ANALYSIS_ROLE_TABS.filter((tab) => tab.id !== "buyer" || !isCompany);
  const activeRole = isCompany && role === "buyer" ? "overview" : role;

  return (
    <>
      <label className={styles.period}>
        <CalendarDays size={16} />
        <select
          value={range}
          aria-label="Analiz dönemi"
          onChange={(event) => {
            setLoading(true);
            setError(null);
            setRange(Number(event.target.value) as RangeDays);
          }}
        >
          {([7, 30, 90] as RangeDays[]).map((days) => (
            <option key={days} value={days}>Son {days} gün</option>
          ))}
        </select>
        <ChevronDown size={15} />
      </label>
      <div role="tablist" className={styles.tabs} aria-label="Analiz görünümü">
        {visibleTabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${tabsId}-${tab.id}`}
            aria-selected={activeRole === tab.id}
            aria-controls={tabsId}
            tabIndex={activeRole === tab.id ? 0 : -1}
            onClick={() => setRole(tab.id)}
            onKeyDown={(event) => {
              const count = visibleTabs.length;
              const next = {
                ArrowRight: (index + 1) % count,
                ArrowLeft: (index - 1 + count) % count,
                Home: 0,
                End: count - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              setRole(visibleTabs[next].id);
              document.getElementById(`${tabsId}-${visibleTabs[next].id}`)?.focus();
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={tabsId} aria-labelledby={`${tabsId}-${activeRole}`} aria-busy={loading} className={styles.content}>
        {loading ? (
          <div className={styles.stats} role="status">
            <span className="sr-only">Analiz yükleniyor…</span>
            {[0, 1, 2, 3].map((slot) => <div key={slot} className={styles.metric} />)}
          </div>
        ) : error ? (
          <div className={styles.empty} role="alert">
            <p>{error}</p>
            <button type="button" className={styles.link} onClick={() => {
              setLoading(true);
              setError(null);
              setRetry((n) => n + 1);
            }}>Yeniden dene</button>
          </div>
        ) : metrics ? (
          <>
            <AnalysisSummary metrics={metrics} role={activeRole} advanced={advanced} range={range} />
            {activeRole !== "buyer" && (
              advancedAvailable && advanced ? (
                <ProfessionalCommerceSection
                  advanced={advanced}
                  submitted={metrics.offers.submitted}
                  accepted={metrics.offers.accepted}
                  rangeDays={range}
                />
              ) : (
                <ProfessionalLockedSection />
              )
            )}
            {children}
            <div className={styles.foot}>
              <p>{workspaceLabel} · {planLabel}</p>
              {activeRole !== "seller" && !isCompany && <p>Talepler, yayımlandıkları tarihe göre sayılır.</p>}
              {activeRole !== "buyer" && (
                <p>Kazanma oranı, bu dönemde gönderdiğiniz tekliflerin kabul edilen payıdır.
                  İşlem, iki taraf da tamamlandığını onayladığında tamamlanmış sayılır.</p>
              )}
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}


export function BasicMarketInsights({
  requestCount,
  averageBudget,
  insufficientData,
}: {
  requestCount: number;
  averageBudget: number | null;
  insufficientData: boolean;
}) {
  if (insufficientData) {
    return (
      <section className={styles.platform}>
        <h2 className={styles.sectionTitle}>Platform özeti</h2>
        <p className="mt-2 text-sm text-[#4b6863]">
          Son 30 günde {requestCount} talep yayımlandı. Ortalama bütçe için henüz yeterli veri yok.
        </p>
      </section>
    );
  }

  return (
    <section className={styles.platform}>
      <h2 className={styles.sectionTitle}>Platform özeti</h2>
      <p className="mt-1 text-sm text-[#4b6863]">
        Talep bütçesi, son 30 günde tüm kullanıcıların yayımladığı taleplerden hesaplanır. Gerçekleşen satış fiyatları farklı olabilir.
      </p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase text-[#4b6863]">
            Yayınlanan talep
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-[#0f1f1d]">
            {requestCount}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase text-[#4b6863]">
            Ort. talep bütçesi
          </dt>
          <dd className="mt-1 text-2xl font-semibold text-[#0f1f1d]">
            {averageBudget != null
              ? `${averageBudget.toLocaleString("tr-TR")} ₺`
              : "Veri yok"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
