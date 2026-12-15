"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, Inbox, Radio, X } from "lucide-react";
import { formatRequestNumber } from "@/lib/request-number";
import { displayHealthValue, offerDuration, type HealthMetrics } from "@/lib/admin-health-presentation";
import type { OfferPerformance, OfferQueue, OfferQueueItem, OfferQueueResponse } from "@/lib/admin-offer-performance";

export type PerformanceData = {
  metrics: HealthMetrics;
  periodDays: number;
  lastUpdatedAt: string;
  performance: OfferPerformance;
  canAccessQueue: boolean;
};

const queues = {
  zeroReach: { label: "Eşleşmeyenler", hint: "En az 10 dakikadır açık, eşleşen firma yok", metric: "zeroReach", icon: Radio },
  noOffer: { label: "Teklif bekleyenler", hint: "En az 24 saattir açık, teklif yok", metric: "noOffer", icon: Clock3 },
  all: { label: "Tüm talepler", hint: "Dönem içinde yayımlananlar", metric: "published", icon: Inbox },
} as const;

const number = (n: number) => n.toLocaleString("tr-TR");
const share = (n: number, total: number) => total > 0
  ? (n / total).toLocaleString("tr-TR", { style: "percent", maximumFractionDigits: 1 }) : "—";
const date = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
const button = "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium text-primary hover:bg-accent disabled:cursor-default disabled:opacity-40";

export function OfferPerformancePanel({ data, queue, onQueueChange }: {
  data: PerformanceData;
  queue: OfferQueue | null;
  onQueueChange: (queue: OfferQueue | null) => void;
}) {
  const { performance, metrics, periodDays, canAccessQueue } = data;
  const active = canAccessQueue ? queue : null;
  const container = useRef<HTMLElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (location.hash === "#teklif-performansi") container.current?.scrollIntoView({ block: "start" });
  }, []);
  return <section ref={container} id="teklif-performansi" aria-label="Talep ve teklif performansı" className="min-w-0 tabular-nums">
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-semibold tracking-tight">Talep ve teklif performansı</h2>
      <span className="text-xs text-muted-foreground">Son {periodDays} gün · {date.format(new Date(data.lastUpdatedAt))}</span>
    </div>
    <dl className="grid gap-3 lg:grid-cols-3">
      <div className="rounded-xl border border-primary/20 bg-accent p-4">
        <dt className="text-sm font-medium text-teal-900">Teklif alan talepler</dt>
        <dd className="my-1 text-3xl font-semibold tracking-tight text-teal-900">{displayHealthValue(metrics, "offerCoverage")}</dd>
        <dd className="text-xs leading-5 text-teal-900">{metrics.published > 0
          ? `Yayımlanan ${number(metrics.published)} talepten ${number(performance.covered)} tanesi en az bir teklif aldı.`
          : "Bu dönemde talep yayımlanmadı."}</dd>
      </div>
      <div className="rounded-xl border border-border bg-card p-4">
        <dt className="text-sm font-medium">İlk teklife kadar geçen süre</dt>
        <dd className="my-1 text-3xl font-semibold tracking-tight">{offerDuration(performance.medianFirstOfferMinutes)}</dd>
        <dd className="text-xs leading-5 text-muted-foreground">{performance.medianFirstOfferMinutes == null
          ? "Süreyi hesaplamak için veri yok." : "Teklif alan taleplerde ortanca süre (medyan)."}</dd>
      </div>
      <div className="rounded-xl border border-border bg-card p-4">
        <dt className="text-sm font-medium">Teklif kabul oranı</dt>
        <dd className="my-1 text-3xl font-semibold tracking-tight">{displayHealthValue(metrics, "acceptanceRate")}</dd>
        <dd className="text-xs leading-5 text-muted-foreground">{metrics.offers > 0
          ? `Bu dönemde gönderilen ${number(metrics.offers)} teklifin bugüne kadar kabul edilen kısmı.`
          : "Bu dönemde teklif gönderilmedi."}</dd>
      </div>
      {([
        ["En az üç satıcıdan teklif", performance.threeSellers, metrics.published, "talep", "Aynı firmanın farklı teklifleri bir kez sayılır."],
        ["Karşılıklı tamamlanan işler", performance.confirmedDeals, metrics.published, "talep", "İşin tamamlandığını hem alıcı hem satıcı doğruladı."],
        ["Yeniden talep açanlar", performance.repeatBuyers, performance.buyers, "alıcı", "Seçilen dönemde en az iki talep yayımlayan alıcılar."],
      ] as const).map(([title, count, total, unit, description]) =>
        <div key={title} className="rounded-xl border border-border bg-card p-4">
          <dt className="text-sm font-medium">{title}</dt>
          <dd className="my-1 text-3xl font-semibold tracking-tight">{share(count, total)}</dd>
          <dd className="text-xs leading-5 text-muted-foreground">
            {total > 0 && <span className="block font-medium text-foreground">{number(count)} / {number(total)} {unit}</span>}
            {description}
          </dd>
        </div>)}
    </dl>
    <p className="mt-3 text-xs leading-5 text-muted-foreground">
      Pilot hedefleri · En az bir teklif %85 · Üç ayrı satıcı %60 · İlk teklif medyanı 60 dakikanın altında · Karşılıklı tamamlama %30 · Yeniden talep %40
    </p>
    <div className="mt-3 grid gap-2 lg:grid-cols-3">
      {(["zeroReach", "noOffer", "all"] as const).map(key => {
        const { metric, label, hint, icon: Icon } = queues[key];
        const selected = active === key;
        const content = <>
          <Icon aria-hidden className={`size-5 shrink-0 ${key !== "all" && metrics[metric] > 0 ? "text-amber-700" : "text-primary"}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{label}</span>
            <span className="mt-1 block text-xs leading-4 text-muted-foreground">{hint}</span>
          </span>
          <strong className="text-lg">{displayHealthValue(metrics, metric)}</strong>
        </>;
        const base = "flex min-w-0 items-center gap-2 rounded-xl border p-3 text-left";
        return canAccessQueue
          ? <button type="button" key={key} ref={selected ? selectedButton : undefined} aria-expanded={selected} aria-controls={selected ? "performans-talepleri" : undefined}
            onClick={() => onQueueChange(selected ? null : key)}
            className={`${base} cursor-pointer hover:border-primary/60 ${selected ? "border-primary bg-accent" : "border-border bg-card"}`}>
            {content}<ChevronDown aria-hidden className={`size-4 shrink-0 text-primary ${selected ? "rotate-180" : ""}`}/>
          </button>
          : <div key={key} className={`${base} border-border bg-card`}>{content}</div>;
      })}
    </div>
    {active && <RequestQueue key={`${periodDays}-${active}`} queue={active} days={periodDays} onClose={() => { selectedButton.current?.focus(); onQueueChange(null); }}/>}
    {!canAccessQueue && <p className="mt-3 text-xs text-muted-foreground">Talep listesini açmak için talep ve teklif görüntüleme yetkisi gerekiyor.</p>}
    <GroupResults data={performance} />
  </section>;
}

function GroupResults({ data }: { data: OfferPerformance }) {
  const [group, setGroup] = useState<"byCategory" | "byCity">("byCategory");
  const rows = data[group];
  return <section className="mt-5 rounded-xl border border-border bg-card">
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <h3 className="font-semibold">Teklif alma oranları</h3>
        <p className="mt-1 text-xs text-muted-foreground">En çok talep yayımlanan 10 {group === "byCategory" ? "kategori" : "şehir"}.</p>
      </div>
      <div role="group" aria-label="Gruplama" className="inline-flex rounded-xl bg-muted p-1">
        {(["byCategory", "byCity"] as const).map(key => <button type="button" key={key} aria-pressed={group === key} onClick={() => setGroup(key)}
          className={`min-h-9 cursor-pointer rounded-lg px-4 text-sm font-medium ${group === key ? "bg-card text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {key === "byCategory" ? "Kategori" : "Şehir"}
        </button>)}
      </div>
    </div>
    {!rows.length && <p className="border-t border-border p-4 text-sm text-muted-foreground">Bu dönem için gösterilecek kayıt yok.</p>}
    <ul>
      {rows.map((row, index) => {
        const percent = row.published > 0 ? row.covered / row.published * 100 : null;
        return <li key={row.label + index} className="grid items-center gap-3 border-t border-border px-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-6">
          <h4 className="text-sm font-semibold [overflow-wrap:anywhere]">{row.label}</h4>
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-muted-foreground">
              <span>{number(row.covered)} / {number(row.published)} talep teklif aldı</span>
              <strong className="text-sm text-foreground">{percent == null ? "—" : `%${number(Math.round(percent * 10) / 10)}`}</strong>
            </div>
            <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${percent ?? 0}%` }}/></div>
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span><strong className="text-foreground">{number(row.offers)}</strong> teklif</span>
            <span>İlk teklif (medyan) <strong className="text-foreground">{offerDuration(row.medianFirstOfferMinutes)}</strong></span>
          </div>
        </li>;
      })}
    </ul>
  </section>;
}

function RequestQueue({ days, queue, onClose }: { days: number; queue: OfferQueue; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<OfferQueueResponse | null>(null);
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => { controller.abort(); setError(true); }, 20_000);
    const query = new URLSearchParams({ days: String(days), queue, page: String(page) });
    fetch(`/api/admin/health?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const value: OfferQueueResponse = await response.json();
        if (!value.ok || value.queue !== queue || !Array.isArray(value.items)) throw new Error();
        if (!controller.signal.aborted) setResult(value);
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [days, queue, page, retry]);

  function go(next: number) {
    setResult(null);
    setPage(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }

  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  return <section id="performans-talepleri" aria-labelledby="performans-liste-baslik" className="mt-3 overflow-hidden rounded-xl border border-primary/25 bg-card">
    <div className="flex items-center justify-between gap-2 bg-accent px-4 py-3">
      <div>
        <h3 ref={heading} id="performans-liste-baslik" tabIndex={-1} className="font-semibold">{queues[queue].label}</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">Detayı açan firmalar, eşleşen firmalar arasında bir kez sayılır. Eski görüntülemeler eksik olabilir. Çizgi, kayıtlı ölçüm olmadığını gösterir.</p>
      </div>
      <button type="button" onClick={onClose} className="shrink-0 cursor-pointer rounded-lg p-2 hover:bg-card" aria-label="Talep listesini kapat"><X size={18}/></button>
    </div>
    {error ? <div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">
      Talep listesi alınamadı.
      <button type="button" className={button} onClick={() => { setError(false); setRetry(n => n + 1); }}>Tekrar dene</button>
    </div> : !result ? <p role="status" className="p-5 text-sm text-muted-foreground">Talepler yükleniyor…</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-muted-foreground" role="status">
        <span>{result.total ? `${number(result.total)} talep · Sayfa ${result.page} / ${totalPages}` : "Bu dönemde koşulu sağlayan talep yok."}</span>
        {result.total > 0 && !result.items.length && <button type="button" onClick={() => go(1)} className={button}>İlk sayfaya dön</button>}
      </div>
      <ul>{result.items.map(item => <RequestLine key={item.id} item={item} />)}</ul>
      {totalPages > 1 && <nav aria-label="Talep sayfaları" className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3">
        <button type="button" className={button} disabled={result.page <= 1} onClick={() => go(result.page - 1)}><ChevronLeft size={16}/>Önceki</button>
        <button type="button" className={button} disabled={result.page >= totalPages} onClick={() => go(result.page + 1)}>Sonraki<ChevronRight size={16}/></button>
      </nav>}
    </>}
  </section>;
}

function RequestLine({ item }: { item: OfferQueueItem }) {
  const stats = [
    ["Eşleşen firma", number(item.matchedCompanies)],
    ["Detayı açan firma", item.views == null ? "—" : number(item.views)],
    ["Teklif veren firma", number(item.offeringCompanies)],
    ["Bireysel teklif", number(item.individualOffers)],
    ["Toplam teklif", number(item.offers)],
    ["İlk teklif", offerDuration(item.firstOfferMinutes)],
  ];
  return <li className="grid min-w-0 items-center gap-3 border-t border-border p-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:gap-6">
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Link href={`/admin/requests/${encodeURIComponent(item.id)}`} prefetch={false} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-8 max-w-full items-center gap-1.5 font-semibold text-primary hover:underline">
        <span className="line-clamp-2">{item.title?.trim() || formatRequestNumber(item.requestNumber)}</span>
        <ArrowUpRight size={16} className="shrink-0" aria-hidden/><span className="sr-only">Talebi yeni sekmede aç</span>
      </Link>
      <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
        {item.title?.trim() && item.requestNumber ? `${formatRequestNumber(item.requestNumber)} · ` : ""}
        {item.categoryName} · {item.city || "Şehir belirtilmedi"} · <time dateTime={item.publishedAt}>{date.format(new Date(item.publishedAt))}</time>
      </p>
      {item.reason && <p className="mt-1 text-sm leading-5">{item.reason}</p>}
    </div>
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">{stats.map(([name, count]) => <div key={name}>
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="mt-1 text-sm font-semibold">{count}</dd>
    </div>)}</dl>
  </li>;
}
