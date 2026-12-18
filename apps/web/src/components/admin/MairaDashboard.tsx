"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Activity, ArrowUpRight, BarChart3, Check, CircleDollarSign, Coins, ImageIcon, KeyRound, Link2, PackageOpen, RefreshCw, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";
import { AI_PRICES, AI_PRICES_CHECKED_ON } from "@/lib/ai/ai-prices";
import { usdLabel, usdToKurus } from "@/lib/billing/usd-try";
import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS } from "@/lib/maira/credits";
import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";
import { MairaMargin } from "./MairaMargin";
import type { MairaActivity } from "@/server/admin/maira-activity";
import type { OpenAiProjectCosts } from "@/server/admin/openai-costs";
import type { AiCostLine, AiCostSummary } from "@/server/ai/usage-costs";

type Connection = {
  budget: number | null; vault: boolean; storage: boolean; locked: boolean;
  panel: boolean; configured: boolean; model: string; enabled: boolean; project: OpenAiProjectCosts;
};
type Quote = { rate: number; date: string } | null;
type Props = {
  summary: AiCostSummary | null; activity: MairaActivity | null;
  connection: Connection | null; date: string; quote: Quote;
};
const count = (n: number) => n.toLocaleString("tr-TR");
const money = (n: number, currency = "USD") => n.toLocaleString("tr-TR", {
  minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.01 ? 5 : 2,
}) + " " + currency;
const price = (usd: number, quote: Quote) => quote ? money(usdToKurus(usd, quote.rate) / 100, "TL") : "Kur bekleniyor";
const expense = (line: AiCostLine) => line.cost === null ? "Eksik veri" : money(line.cost);
const external = { target: "_blank", rel: "noopener noreferrer" };
const receipt = "https://platform.openai.com/usage";
const keys = "https://platform.openai.com/api-keys";
const billing = "https://platform.openai.com/settings/organization/billing/overview";

function Budget({ summary, info, quote, edit }: { summary: AiCostSummary | null; info: Connection; quote: Quote; edit: () => void }) {
  const budget = info.budget;
  const measured = info.project.usd !== null;
  const spent = info.project.usd ?? summary?.month.cost ?? null;
  const share = budget && spent !== null ? spent / budget : null;
  const diff = budget && spent !== null ? budget - spent : null;
  const warning = share !== null && share >= 0.8;
  return <section className="md-budget">
    <div className="md-row"><h2><Wallet size={18} /> Aylık API bütçesi</h2>
      <button type="button" onClick={edit}><SlidersHorizontal size={15} /> {budget ? "Düzenle" : "Bütçe belirle"}</button>
    </div>
    <div className="md-amount">{spent === null ? "Hesaplanamadı" : money(spent)}
      {budget && <small> / {money(budget)}</small>}
    </div>
    <p>{measured ? "OpenAI proje harcaması" : "Talepo kullanım tahmini"}{spent !== null && quote ? " · " + money(spent * quote.rate, "TL") : ""}</p>
    {share !== null && diff !== null ? <>
      <div className="md-track" role="meter" aria-label="Aylık bütçe kullanımı" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, share * 100))}>
        <span style={{ width: Math.max(0, Math.min(100, share * 100)) + "%", background: warning ? "#ffcf81" : undefined }} />
      </div>
      <div className="md-row"><b>%{(share * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} kullanıldı</b>
        <b>{diff < 0 ? "Aşım" : "Kalan"} {money(Math.abs(diff))}</b></div>
      {warning && <p role="alert">{share >= 1 ? "Aylık bütçeye ulaşıldı." : "Bütçenin en az %80’i kullanıldı."} API çalışmaya devam eder.</p>}
    </> : <p className="md-gap">{!budget ? "Hedef belirleyerek kalan bütçeyi takip edin." : "Eksik verilerle kalan tutar hesaplanmaz."}</p>}
  </section>;
}

function Trend({ lines }: { lines: AiCostLine[] }) {
  const [active, setActive] = useState(0);
  const max = Math.max(0.0001, ...lines.map(v => v.knownCost));
  const day = lines[active] ?? lines[0];
  if (!day) return null;
  const label = (line: AiCostLine) => line.key.split("-").reverse().slice(0, 2).join(".") + " · " + expense(line) + " · " + count(line.calls) + " çağrı";
  return <section className="md-card md-trend">
    <div className="md-row"><h2><BarChart3 size={18} /> Günlük maliyet</h2><span>Son 14 gün</span></div>
    <p aria-live="polite">{label(day)}</p>
    <div className="md-bars">
      {lines.map((line, i) =>
        <button key={line.key} title={label(line)} aria-label={label(line)} type="button" aria-pressed={i === active}
          onFocus={() => setActive(i)} onClick={() => setActive(i)} onMouseEnter={() => setActive(i)}>
          <span style={{ height: Math.max(line.knownCost ? 3 : 0, 93 * line.knownCost / max) + "%" }} />
          <small>{line.key.slice(-2)}</small>
        </button>
      ).reverse()}
    </div>
  </section>;
}

function Costs({ data }: { data: AiCostSummary }) {
  const [daily, setDaily] = useState(false);
  const lines = daily ? data.byDay : data.byFeatureThisMonth;
  return <section className="md-card">
    <div className="md-row"><h2>API maliyet dökümü</h2>
      <div className="md-switch">{["Araçlar", "Günler"].map((label, i) =>
        <button key={label} type="button" aria-pressed={Boolean(i) === daily} onClick={() => setDaily(!!i)}>{label}</button>)}</div>
    </div>
    {data.month.unpricedCalls > 0 && <p className="md-alert">Bu ay {count(data.month.unpricedCalls)} çağrıda kullanım bilgisi veya fiyat eksik. Hesaplanabilen kısım {money(data.month.knownCost)}.</p>}
    {data.unknownModels.length > 0 && <p>Fiyatı bulunamayan modeller · {data.unknownModels.join(", ")}</p>}
    {lines.length ? <div className="md-scroll"><table>
      <thead><tr>{[daily ? "Gün" : "Bu ay", "Çağrı", "Başarısız", "Giriş token", "Çıkış token", "Çağrı başına", "Tahmini maliyet"].map(v => <th key={v}>{v}</th>)}</tr></thead>
      <tbody>{lines.map(l => <tr key={l.key}><th>{l.label}</th><td>{count(l.calls)}</td><td>{count(l.failed)}</td>
        <td>{count(l.inputTokens)}</td><td>{count(l.outputTokens)}</td><td>{l.cost === null || !l.calls ? "—" : money(l.cost / l.calls)}</td><td>{expense(l)}</td></tr>)}</tbody>
    </table></div> : <p>Bu ay henüz çağrı yok.</p>}
    <details><summary>Tahmin nasıl hesaplanıyor?</summary>
      <p>Talepo’ya ulaşan token sayıları model fiyatıyla çarpılır. Eksik kayıtlar ve farklı fiyatlandırmalar nedeniyle fatura değişebilir. Fiyat kontrolü {AI_PRICES_CHECKED_ON}.</p>
      {Object.entries(AI_PRICES).map(([m, p]) => <p key={m}>{m} · Bir milyon token için giriş {p.input} USD, önbellek {p.cachedInput} USD, çıkış {p.output} USD.</p>)}
    </details>
  </section>;
}

function Packages({ activity, quote }: { activity: MairaActivity; quote: Quote }) {
  const { actions, totals, packs } = activity;
  return <>
    <div className="md-metrics">
      {([[Coins, "Aylık krediden", totals.monthly], [Wallet, "Ek krediden", totals.extra], [Check, "Ücretsiz deneme", totals.trials], [ImageIcon, "Yeni görsel", actions.find(a => a.action === "illustration")?.uses ?? 0]] as const).map(([Icon, label, amount]) => {
        return <div className="md-metric" key={label}><span><Icon size={17} />{label}</span><strong>{count(amount)}</strong></div>;
      })}
    </div>
    <section className="md-card">
      <h2>Bu ay Maira kullanımı</h2>
      <div className="md-scroll"><table>
        <thead><tr>{["İşlem", "Birim kredi", "Kullanım", "Ücretsiz", "Aylık kredi", "Ek kredi", "Toplam kredi"].map(v => <th key={v}>{v}</th>)}</tr></thead>
        <tbody>{actions.map(a => <tr key={a.action}><th>{a.label}</th><td>{MAIRA_COSTS[a.action]}</td><td>{count(a.uses)}</td><td>{count(a.trials)}</td><td>{count(a.monthly)}</td><td>{count(a.extra)}</td><td>{count(a.monthly + a.extra)}</td></tr>)}</tbody>
      </table></div>
      <p>Profesyonel üyelik ayda {count(MAIRA_MONTHLY_CREDITS)} Maira kredisi ve sınırsız teklif içerir. Yeni görseller yalnızca bu planda üretilir.</p>
    </section>
    {!!packs.length && <section className="md-card">
      <div className="md-row"><h2><PackageOpen size={18} /> Paket hareketleri</h2><span>Profesyonel · {usdLabel(PROFESSIONAL_MONTHLY_USD)} / ay · {price(PROFESSIONAL_MONTHLY_USD, quote)}</span></div>
      <div className="md-scroll"><table>
        <thead><tr>{["Paket", "Fiyat", "TL karşılığı", "Satın alma", "İade", "Test alımı", "Test iadesi"].map(v => <th key={v}>{v}</th>)}</tr></thead>
        <tbody>{packs.map(p => <tr key={p.id}><th>{count(p.credits)} {p.kind === "offer" ? "ek teklif" : "Maira kredisi"}</th>
          <td>{usdLabel(p.priceUsd)}</td><td>{price(p.priceUsd, quote)}</td><td>{count(p.purchases)}</td><td>{count(p.refunds)}</td><td>{count(p.mockPurchases)}</td><td>{count(p.mockRefunds)}</td></tr>)}</tbody>
      </table></div><p>Hareketler bu ayki işlem adetlerini gösterir. Test işlemleri satışlara dahil edilmez.</p>
    </section>}
  </>;
}

function Settings({ info, refresh, quote }: { info: Connection; refresh: () => void; quote: Quote }) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [budget, setBudget] = useState(info.budget?.toString().replace(".", ",") ?? "");
  const [confirm, setConfirm] = useState(false);
  async function save(action: string, arg?: string) {
    if (busy) return;
    setNote(null);
    setBusy(action);
    try {
      const check = action === "check_connection";
      const body = action === "budget" ? { action, budgetUsd: arg ? Number(arg.replace(",", ".")) : null }
        : action === "connect" ? { action, apiKey: arg } : { action };
      const res = await fetch(check ? "/api/admin/request-engine" : "/api/admin/maira-settings", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await res.json();
      if (res.ok && result.ok) {
        setNote({ ok: true, text: check ? "Model erişimi doğrulandı. İçerik üretilmedi." : result.message });
        if (action === "budget" && !arg) setBudget("");
        if (!check) refresh();
      } else setNote({ ok: false, text: result.message || "İşlem yapılamadı. Erişim yetkinizi kontrol edin." });
    } catch {
      setNote({ ok: false, text: "İşlem doğrulanamadı. Bağlantınızı kontrol edip yeniden deneyin." });
    } finally { setBusy(""); setConfirm(false); }
  }
  function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const key = String(new FormData(e.currentTarget).get("secret") || "").trim();
    e.currentTarget.reset();
    void save("connect", key);
  }
  const valid = /^\d{1,8}([.,]\d{1,2})?$/.test(budget) && +budget.replace(",", ".") >= 0.01 && +budget.replace(",", ".") <= 10000000;
  return <>
    {note && <div role="status" className={note.ok ? "md-notice" : "md-alert"}>{note.text}</div>}
    {!info.storage && <p className="md-alert">Ayar tablosuna erişilemiyor. Veritabanı güncellemesini ve bağlantıyı kontrol edin.</p>}
    <div className="md-grid">
      <section className="md-card md-settings">
        <h2><KeyRound size={19} /> OpenAI bağlantısı</h2>
        <p>Talepo’nun Maira işlemleri için kullanacağı proje anahtarını bağlayın.</p>
        <div className="md-summary">
          <div className="md-row"><span>Anahtar kaynağı</span><b>{info.locked ? "Erişilemiyor" : info.panel ? "Şifreli panel kaydı" : info.configured ? "Sunucu" : "Ayarlanmadı"}</b></div>
          <div className="md-row"><span>Ana model</span><b>{info.model}</b></div>
          <div className="md-row"><span>Görsel üretimi</span><b>Profesyonel · {MAIRA_COSTS.illustration} kredi</b></div>
        </div>
        {info.configured && !info.enabled && <p className="md-alert">Sunucu ayarlarında Maira kapalı.</p>}
        {!info.vault && <p className="md-alert">Anahtar kaydı için sunucuda TALEPO_MAIRA_VAULT_KEY tanımlanmalı.</p>}
        <form onSubmit={link}>
          <div className="md-row"><label htmlFor="maira-api">Proje API anahtarı</label>
            <a href={keys} {...external}>Anahtar oluştur <ArrowUpRight size={15} /></a></div>
          <input type="password" name="secret" id="maira-api" placeholder="sk-proj-…" autoComplete="new-password" spellCheck={false} disabled={!info.vault || !info.storage || !!busy} required maxLength={515} />
          <p>Bağlantı doğrulandıktan sonra anahtar şifreli kaydedilir. Bu alanda tekrar gösterilmez.</p>
          <div className="md-actions"><button className="md-primary" disabled={!!busy || !info.vault || !info.storage}>{busy === "connect" ? "Doğrulanıyor…" : "Doğrula ve bağla"}</button>
            <button type="button" disabled={!!busy || !info.enabled || !info.configured} onClick={() => void save("check_connection")}>{busy === "check_connection" ? "Sınanıyor…" : "Bağlantıyı test et"}</button></div>
        </form>
        {(info.panel || (info.locked && info.storage)) && (!confirm
          ? <button className="md-text" onClick={() => setConfirm(true)} disabled={!!busy}>Panel anahtarını kaldır</button>
          : <div className="md-gap"><p>Panel anahtarı silinecek. Varsa sunucudaki anahtar devreye girecek.</p>
            <div className="md-actions"><button disabled={!!busy} onClick={() => void save("disconnect")}>Kaldır</button><button onClick={() => setConfirm(false)}>Vazgeç</button></div></div>)}
      </section>
      <div className="md-stack">
        <section className="md-card md-settings">
          <h2><CircleDollarSign size={19} /> Bütçe uyarısı</h2>
          <p>Hedefin %80’inde ve tamamına ulaşıldığında panelde uyarı görünür. API otomatik kapanmaz.</p>
          <form onSubmit={e => { e.preventDefault(); if (valid) void save("budget", budget); }}>
            <label htmlFor="maira-budget">Aylık bütçe (USD)</label>
            <input type="text" inputMode="decimal" id="maira-budget" maxLength={11} value={budget} placeholder="Tutar girin" onChange={e => setBudget(e.target.value)} />
            {budget && !valid && <p role="alert">0,01 ile 10.000.000 USD arasında bir tutar girin.</p>}
            {valid && quote && <p>{money(Number(budget.replace(",", ".")) * quote.rate, "TL")} · TCMB döviz satış kuru</p>}
            <div className="md-actions"><button className="md-primary" disabled={!!busy || !valid || !info.storage}>Bütçeyi kaydet</button>
              {info.budget && <button type="button" disabled={!!busy || !info.storage} onClick={() => void save("budget")}>Hedefi kaldır</button>}</div>
          </form>
        </section>
        <section className="md-card md-settings">
          <h2><ShieldCheck size={18} /> OpenAI proje harcaması</h2>
          <p>{info.project.usd !== null ? money(info.project.usd) + " · Bu ay OpenAI tarafından bildirilen tutar. Son kullanımlar gecikebilir."
            : info.project.status === "unavailable" ? "Proje harcaması alınamadı. Bütçe takibinde Talepo tahmini kullanılıyor."
              : "Henüz bağlı değil. Talepo, kaydedilen tokenlardan maliyet tahmini yapıyor."}</p>
          {info.project.usd === null && <details><summary>Proje harcaması nasıl bağlanır?</summary><p>Sunucuda TALEPO_OPENAI_PROJECT_ID ve TALEPO_OPENAI_COSTS_ADMIN_KEY tanımlanır. Yönetici anahtarını proje anahtarı alanına girmeyin.</p></details>}
          <div className="md-actions"><a href={receipt} {...external}>Kullanım <ArrowUpRight size={15} /></a><a href={billing} {...external}>Faturalandırma <ArrowUpRight size={15} /></a></div>
        </section>
      </div>
    </div>
  </>;
}

export function MairaDashboard({ summary, activity, date, connection, quote }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const refresh = () => start(() => router.refresh());
  const [tab, setTab] = useState(0);
  const active = connection?.enabled && connection.configured;
  const tabs = ["Genel bakış", "Krediler ve paketler", ...(connection ? ["Bağlantı ve bütçe"] : [])];
  const metrics = summary && [
    { icon: Activity, ...summary.today }, { icon: BarChart3, ...summary.month }, { icon: Coins, ...summary.last30 },
  ];
  return <div className="maira-admin" data-testid="admin-ai-cost">
    <header className="md-row md-heading">
      <div><h1>Maira ve API bütçesi</h1><p>{date} · İstanbul{quote && " · 1 USD = " + quote.rate.toLocaleString("tr-TR", { minimumFractionDigits: 4 }) + " TL"}</p></div>
      <div className="md-tools">{connection && <button className={"md-state" + (active ? " is-on" : "")} onClick={() => setTab(2)}><Link2 size={16} />
        {connection.locked ? "Anahtar kilitli" : active ? "API yapılandırıldı" : connection.configured ? "API kapalı" : "API bağla"}</button>}
        <button aria-label="Verileri yenile" title="Verileri yenile" disabled={pending} onClick={refresh}><RefreshCw size={16} className={pending ? "animate-spin" : ""} /></button></div>
    </header>
    <div className="md-tabs" role="group" aria-label="Maira raporları">{tabs.map((name, i) =>
      <button key={name} aria-pressed={i === tab} onClick={() => setTab(i)}>{name}</button>)}</div>
    {tab === 0 && <>
      {!summary && <p className="md-alert">Kullanım kayıtları okunamadı. Bağlantıyı kontrol edip yenileyin.</p>}
      <div className={"md-grid" + (!connection || !summary ? " md-single" : "")}>
        {connection && <Budget summary={summary} info={connection} quote={quote} edit={() => setTab(2)} />}
        {summary && <Trend lines={summary.byDay} />}
      </div>
      {metrics && <div className="md-metrics">
        {metrics.map(({ icon: Icon, ...line }) => <div className="md-metric" key={line.key}><span><Icon size={17} />{line.label} · Tahmin</span>
          <strong data-testid={"ai-cost-" + line.key}>{expense(line)}</strong><p>{count(line.calls)} çağrı · {count(line.failed)} başarısız</p></div>)}
        {activity && <button className="md-metric" onClick={() => setTab(1)}><span><Coins size={17} /> Bu ay kullanılan kredi <ArrowUpRight size={15} /></span>
          <strong>{count(activity.totals.monthly + activity.totals.extra)}</strong><p>{count(activity.totals.uses)} işlem · {count(activity.totals.trials)} deneme</p></button>}
      </div>}
      {summary && <Costs data={summary} />}
    </>}
    {tab === 1 && (activity ? <Packages activity={activity} quote={quote} /> : <p className="md-alert">Paket hareketleri okunamadı. Tekrar deneyin.</p>)}
    {tab === 2 && connection && <>
      <MairaMargin key={quote?.rate} rate={quote?.rate} />
      <Settings info={connection} refresh={refresh} quote={quote} />
    </>}
    <footer>{quote ? "TL karşılıkları TCMB’nin " + quote.date + " tarihli döviz satış kuruyla hesaplanır." : "TCMB kuru alınamadığı için yalnızca dolar fiyatları gösteriliyor."}</footer>
  </div>;
}
