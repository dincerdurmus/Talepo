"use client";

import { useCallback, useEffect, useReducer, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { OfferPerformancePanel, type PerformanceData } from "./OfferPerformancePanel";
import type { OfferQueue } from "@/lib/admin-offer-performance";
import { AlertTriangle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ADMIN_HEALTH_LABELS, displayHealthValue, healthMetricDisplay, healthMetricSummary } from "@/lib/admin-health-presentation";

type Data = PerformanceData;
type State = { status: "idle" | "loading" | "success" | "error"; data: Data | null; error: string };
type Action = { type: "loading" } | { type: "success"; data: Data } | { type: "error"; error: string };
const initial: State = { status: "idle", data: null, error: "" };

function reducer(state: State, action: Action): State {
  if (action.type === "loading") return { ...state, status: "loading", error: "" };
  if (action.type === "success") return { status: "success", data: action.data, error: "" };
  return { ...state, status: "error", error: action.error };
}

type Check = { ok: boolean; detail?: string };
type Checks = Partial<Record<"database" | "email_provider" | "billing_provider" | "expiry_reminders" | "stock_release" | "no_offer_followup" | "reorder_reminders", Check>>;

function ServiceStatus({ checks }: { checks: Checks | null }) {
  const email = checks?.email_provider;
  const billing = checks?.billing_provider;
  const reminders = checks?.expiry_reminders;
  const reminderStatus: Record<string, string> = {
    active: "Saatlik kontrol çalışıyor. Son 7 güne giren talepler için bir kez uygulama içi bildirim gönderilir.",
    starting: "İlk kontrol bekleniyor.",
    retrying: "Kontrol tamamlanamadı. Beş dakika içinde yeniden denenecek.",
    delayed: "Son kontrol gecikti. Uygulama sürecini kontrol edin.",
    off: "Otomatik kontrol kapalı.",
  };
  const status = (check: Check | undefined, description: string) =>
    check?.ok ? description : reminderStatus[check?.detail ?? ""] ?? "Kontrol edilemedi";
  const rows = [
    ["Veritabanı", checks?.database?.ok ? "Bağlantı kuruldu" : checks?.database ? "Bağlantı kurulamadı" : "Kontrol edilemedi", checks?.database?.ok],
    ["Süre hatırlatmaları", reminderStatus[reminders?.detail ?? ""] ?? "Kontrol edilemedi", reminders?.ok],
    ["Gizli Envanter", status(checks?.stock_release, "24 saatini dolduran eşleşmeler her dakika kontrol ediliyor."), checks?.stock_release?.ok],
    ["Teklifsiz talepler", status(checks?.no_offer_followup, "12 ve 48 saatlik öneriler saatte bir kontrol ediliyor."), checks?.no_offer_followup?.ok],
    ["Tekrar alım", status(checks?.reorder_reminders, "Alıcıların seçtiği hatırlatmalar saatte bir kontrol ediliyor."), checks?.reorder_reminders?.ok],
    ["E-posta", email?.ok ? "Sağlayıcı ayarlı" : email?.detail?.startsWith("NONE")
      ? "Kapalı. Şifre sıfırlama ve doğrulama e-postaları gönderilemiyor." : "Kontrol edilemedi", email?.ok],
    ["Ödeme", billing?.detail === "NONE" ? "Kapalı. Çevrim içi tahsilat için sağlayıcı gerekli."
      : billing?.detail === "MOCK_DEV" ? "Test modu" : billing?.detail === "iyzico:HEALTHY" && billing.ok
        ? "Sağlayıcı ayarlı" : !billing || billing.detail === "billing_status_unavailable" ? "Kontrol edilemedi" : "Sağlayıcı ayarlarını kontrol edin.",
      billing?.detail === "iyzico:HEALTHY" && billing.ok],
  ] as const;
  return <section aria-label="Hizmet durumu" className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {rows.map(([name, desc, ok]) => <div key={name} className="rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">{name}</h2>
      <p className={ok ? "mt-2 text-sm text-primary" : "mt-2 text-sm text-amber-900"}>{desc}</p>
    </div>)}
  </section>;
}

export function HealthCenter() {
  const [checks, setChecks] = useState<Checks | null>(null);
  const params = useSearchParams();
  const period = params.get("days");
  const days = period === "7" ? 7 : period === "90" ? 90 : 30;
  const queueValue = params.get("queue");
  const queue = queueValue === "noOffer" || queueValue === "zeroReach" || queueValue === "all" ? queueValue : null;
  const [revision, setRevision] = useState(0);
  function select(nextDays: number, nextQueue: OfferQueue | null) {
    const url = new URL(window.location.href);
    url.searchParams.set("days", String(nextDays));
    if (nextQueue) url.searchParams.set("queue", nextQueue);
    else url.searchParams.delete("queue");
    window.history.replaceState(null, "", url);
  }
  const [state, dispatch] = useReducer(reducer, initial);
  const load = useCallback(async (signal?: AbortSignal) => {
    dispatch({ type: "loading" });
    void fetch("/api/ready", { cache: "no-store", signal })
      .then(response => response.json())
      .then(value => { if (!signal?.aborted) setChecks(value.checks ?? null); })
      .catch(() => { if (!signal?.aborted) setChecks(null); });
    try {
      const response = await fetch(`/api/admin/health?days=${days}`, { cache: "no-store", signal });
      const value = await response.json();
      if (!response.ok || value.ok === false || !value.performance) throw new Error(value.message ?? "Veriler alınamadı.");
      if (!signal?.aborted) dispatch({ type: "success", data: value });
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) return;
      dispatch({ type: "error", error: error instanceof Error && !(error instanceof SyntaxError || error instanceof TypeError) ? error.message : "Veriler alınamadı." });
    }
  }, [days]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, revision]);

  const data = state.data;
  const summary = healthMetricSummary(data?.metrics ?? {});
  const attention = summary.alerts.length > 0 || summary.unknown.length > 0;
  const loading = state.status === "idle" || state.status === "loading";

  return <div>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Yönetim paneline dön</Link>
        <h1 className="mt-5 text-3xl font-semibold">Platform sağlığı</h1>
        <p className="mt-2 text-sm text-muted-foreground">Taleplerin kaçının teklif aldığını inceleyin ve bekleyen kayıtları açın.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {([7, 30, 90] as const).map(value => <Button key={value} size="sm" variant={days === value ? "default" : "outline"} aria-pressed={days === value} onClick={() => select(value, queue)}>{value} gün</Button>)}
        <Button size="sm" variant="outline" disabled={loading} onClick={() => setRevision(n => n + 1)}><RefreshCw className="h-3.5 w-3.5" />Yenile</Button>
      </div>
    </div>
    {!loading && <ServiceStatus checks={checks} />}
    {loading ? <div className="mt-8 grid gap-3 sm:grid-cols-4" role="status">
      <span className="sr-only">Sağlık verileri yükleniyor.</span>{[1, 2, 3, 4].map(i => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
    </div> : state.status === "error" ? <div className="mt-8 rounded-2xl bg-rose-50 p-5 text-sm text-rose-700" role="alert">
      <p>{state.error}</p><Button className="mt-3" variant="outline" onClick={() => setRevision(n => n + 1)}>Tekrar dene</Button>
    </div> : data ? <>
      <section className={`mt-8 rounded-2xl border p-5 ${attention ? "border-amber-200 bg-amber-50" : "border-primary/25 bg-accent"}`}>
        <div className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-700" /><h2 className="font-semibold">{summary.alerts.length ? `${summary.alerts.length} uyarı bulundu` : summary.unknown.length ? "Bazı ölçümler tamamlanamadı" : "Dönem metriklerinde uyarı yok"}</h2></div>
        {summary.alerts.length > 0 && <ul className="mt-3 space-y-2 text-sm text-muted-foreground">{summary.alerts.map(([key, value]) => <li key={key} className="flex flex-wrap items-center gap-2">
          <strong>{healthMetricDisplay(key, value)}</strong>
          <span>{key === "zeroReach" ? "10 dakikadır firmayla eşleşmeyen talep" : ADMIN_HEALTH_LABELS[key] ?? key}</span>
        </li>)}</ul>}
        {summary.unknown.length > 0 && <p className="mt-3 text-sm text-amber-800">{summary.unknown.map(([key]) => ADMIN_HEALTH_LABELS[key] ?? key).join(", ")} ölçülemedi.</p>}
        {(data.metrics.billingDriftTruncated ?? 0) > 0 && <p className="mt-3 text-sm text-amber-800">Ayrışma taraması sınıra ulaştı. Gösterilen sayı tüm hesapları kapsamıyor olabilir.</p>}
        {!attention && <p className="mt-2 text-sm text-muted-foreground">İzlenen eşiklerde sorun görünmüyor.</p>}
      </section>
      <div className="mt-7">
        <OfferPerformancePanel data={data} queue={queue} onQueueChange={next => select(days, next)}/>
      </div>
      <section className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Diğer göstergeler</h2><span className="text-xs text-muted-foreground">Son güncelleme: {new Date(data.lastUpdatedAt).toLocaleString("tr-TR")}</span></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(data.metrics).filter(([key]) => !["offerCoverage", "acceptanceRate", "noOffer", "zeroReach", "published"].includes(key)).map(([key, value]) => <Card key={key}><CardContent className="p-4">
          <p className="text-xs text-muted-foreground">{ADMIN_HEALTH_LABELS[key] ?? key}</p>
          <p className="mt-2 break-words text-2xl font-semibold">{displayHealthValue(data.metrics, key)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{!Number.isFinite(value) || value < 0 ? "Tekrar ölçüm gerekiyor" : summary.alerts.some(([alertKey]) => alertKey === key) ? "İnceleme gerekiyor" : ""}</p>
        </CardContent></Card>)}</div>
      </section>
    </> : null}
  </div>;
}
