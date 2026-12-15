"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Loader2, Search, ShieldAlert, X } from "lucide-react";
import { moderationSubjectHref } from "@/lib/admin-navigation";
import { MetricCard } from "@/components/admin/MetricCard";
import { OfferPerformancePanel, type PerformanceData } from "./OfferPerformancePanel";
import type { OfferQueue } from "@/lib/admin-offer-performance";
import { SupportRequestLookup } from "@/components/admin/SupportRequestLookup";
import { ReviewHoldQueue } from "@/components/admin/ReviewHoldQueue";
import { isPendingReviewCase } from "@/lib/request/review-hold";

type Permission = string;
type Tab = "health" | "moderation" | "audit";
type Health = PerformanceData;
type Enforcement = "HIDE_CONTENT" | "RESTORE_CONTENT" | "WARN_USER" | "RESTRICT_24H" | "RESTRICT_7D" | "LIFT_RESTRICTION";
type ModerationHistory = { id: string; reason: string; createdAt: string; actor: { name: string | null; email: string | null } };
type Case = { id: string; complaintNumber: number | null; isComplaint: boolean; subjectType: string; subjectId: string; category: string; summary: string; details: string | null; attachmentUrls?: unknown; priority: string; status: string; createdAt: string; updatedAt: string; resolutionNote: string | null; internalNote: string | null; contentModeration: { title?: string; status?: string; moderationHiddenById?: string | null; isModerationHidden: boolean; moderationReason: string | null } | null; targetUserModerationHistory: ModerationHistory[]; sla: { targetHours: number; dueAt: string; remainingMinutes: number; breached: boolean }; reporter: { id: string; name: string | null; email: string | null } | null; targetUser: { id: string; name: string | null; email: string | null; moderationRestrictedUntil: string | null } | null; assignee: { id: string; platformRole: string } | null };
type Audit = { id: string; action: string; reason: string; createdAt: string; actor: { name: string | null; email: string | null }; targetUser: { name: string | null; email: string | null; membershipNumber?: string | null } | null };
type Assignee = { id: string; name: string | null; email: string | null; platformRole?: string };
type MyWorkload = { open: number; investigating: number; closedLastWeek: number; totalActive: number };
type MyHistory = { id: string; reason: string; createdAt: string; metadata: unknown };
type AuditFilters = { days: "7" | "30" | "90" | "all"; action: string; q: string; page: number };
type AuditPagination = { page: number; total: number; totalPages: number };
type Loaded = { health: Health | null; cases: Case[]; audits: Audit[]; auditPagination: AuditPagination; assignees: Assignee[]; canReassign: boolean; canEnforce: boolean; canFilterByAssignee: boolean; viewerId: string | null; myWorkload: MyWorkload; myHistory: MyHistory[] };

const emptyLoaded: Loaded = { health: null, cases: [], audits: [], auditPagination: { page: 1, total: 0, totalPages: 1 }, assignees: [], canReassign: false, canEnforce: false, canFilterByAssignee: false, viewerId: null, myWorkload: { open: 0, investigating: 0, closedLastWeek: 0, totalActive: 0 }, myHistory: [] };
const subscribeToMinute = (onStoreChange: () => void) => { const intervalId = window.setInterval(onStoreChange, 60_000); return () => window.clearInterval(intervalId); };
const getMinuteSnapshot = () => Math.floor(Date.now() / 60_000);
const getServerMinuteSnapshot = () => 0;

export function AdminOperationsCenter({ permissions }: { permissions: Permission[] }) {
  const canModerate = permissions.includes("moderation.view");
  const canAudit = permissions.includes("audit.view");
  const canHealth = permissions.includes("analytics.view");
  const initialTab: Tab = canHealth ? "health" : canModerate ? "moderation" : "audit";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [panelOpen, setPanelOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded>(emptyLoaded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [auditFilters, setAuditFilters] = useState<AuditFilters>({ days: "30", action: "", q: "", page: 1 });

  const endpoint = useMemo(() => {
    if (tab === "health") return "/api/admin/health?days=30";
    if (tab === "moderation") return "/api/admin/moderation";
    const params = new URLSearchParams({ days: auditFilters.days, page: String(auditFilters.page) });
    if (auditFilters.action) params.set("action", auditFilters.action);
    if (auditFilters.q) params.set("q", auditFilters.q);
    return `/api/admin/audit?${params}`;
  }, [auditFilters, tab]);
  // Keep a loaded review queue mounted while refreshing after a decision so
  // its heading can retain keyboard focus when the decided card disappears.
  const refreshTab = useCallback(() => { if (tab !== "moderation" || !loaded.viewerId) setBusy(true); setError(null); setReloadKey((current) => current + 1); }, [tab, loaded.viewerId]);
  const selectTab = useCallback((next: Tab) => { if (next === tab && panelOpen) { setPanelOpen(false); return; } setPanelOpen(true); setBusy(true); setError(null); setTab(next); setReloadKey((current) => current + 1); }, [panelOpen, tab]);
  const togglePanel = useCallback(() => { if (panelOpen) { setPanelOpen(false); return; } selectTab(tab); }, [panelOpen, selectTab, tab]);
  const updateAuditFilters = useCallback((patch: Partial<AuditFilters>) => { setAuditFilters(current => ({ ...current, ...patch, page: patch.page ?? 1 })); setBusy(true); setError(null); setReloadKey((current) => current + 1); }, []);

  useEffect(() => {
    if (!panelOpen) return;
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = window.setTimeout(() => { timedOut = true; controller.abort(); }, 15_000);
    fetch(endpoint, { signal: controller.signal, cache: "no-store" })
      .then(async response => { const data = await response.json(); if (!response.ok || data.ok === false || (tab === "health" && !data.performance)) throw new Error(data.message ?? "Veriler alınamadı."); return data; })
      .then(data => { if (controller.signal.aborted) return; if (tab === "health") setLoaded(current => ({ ...current, health: data })); else if (tab === "moderation") setLoaded(current => ({ ...current, cases: data.items ?? [], assignees: data.assignees ?? [], canReassign: Boolean(data.canReassign), canEnforce: Boolean(data.canEnforce), canFilterByAssignee: Boolean(data.canFilterByAssignee), viewerId: data.viewerId ?? null, myWorkload: data.myWorkload ?? current.myWorkload, myHistory: data.myHistory ?? [] })); else setLoaded(current => ({ ...current, audits: data.items ?? [], auditPagination: data.pagination ?? current.auditPagination })); setError(null); setBusy(false); })
      .catch(reason => { if (timedOut || (reason as DOMException).name !== "AbortError") { setError(timedOut ? "Yanıt zaman aşımına uğradı. Lütfen tekrar deneyin." : "Veriler alınamadı. Lütfen tekrar deneyin."); setBusy(false); } })
      .finally(() => window.clearTimeout(timeoutId));
    return () => { window.clearTimeout(timeoutId); controller.abort(); };
  }, [endpoint, panelOpen, reloadKey, tab]);

  return <section className="mt-8 overflow-hidden rounded-xl border border-border bg-card">
    <nav className="flex flex-wrap items-center gap-3 px-6 py-5">
      {canHealth ? <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3"><button type="button" onClick={() => selectTab("health")} aria-expanded={panelOpen && tab === "health"} className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-accent"><Activity className="h-4 w-4 shrink-0 text-primary" /><span><span className="block font-semibold text-foreground">Talep ve teklif performansı</span><span className="mt-1 block text-xs text-muted-foreground">Eşleşmeler, bekleyen talepler ve ilk teklif süresi</span></span></button>{canModerate ? <Nav active={panelOpen && tab === "moderation"} onClick={() => selectTab("moderation")} icon={ShieldAlert}>Moderasyon{loaded.cases.some((item) => item.isComplaint && !["RESOLVED", "DISMISSED"].includes(item.status)) ? <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] text-rose-700">AÇIK</span> : null}</Nav> : null}{canAudit ? <Nav active={panelOpen && tab === "audit"} onClick={() => selectTab("audit")} icon={ClipboardList}>Denetim kayıtları</Nav> : null}<button type="button" onClick={togglePanel} aria-label="Seçili yönetim panelini aç veya kapat" aria-expanded={panelOpen} className="group -mr-1 ml-auto cursor-pointer rounded-xl p-3 transition-colors hover:bg-accent"><ChevronDown className={`h-5 w-5 text-primary transition-all duration-300 group-hover:text-primary ${panelOpen ? "rotate-180" : ""}`} /></button></div> : <>{canModerate ? <Nav active={panelOpen && tab === "moderation"} onClick={() => selectTab("moderation")} icon={ShieldAlert}>Moderasyon</Nav> : null}{canAudit ? <Nav active={panelOpen && tab === "audit"} onClick={() => selectTab("audit")} icon={ClipboardList}>Denetim kayıtları</Nav> : null}</>}
    </nav>
    {panelOpen ? <div className="border-t border-border p-3 sm:p-6">{busy ? <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div> : error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">{error}<button onClick={refreshTab} className="ml-3 underline">Yeniden dene</button></div> : tab === "health" && loaded.health ? <HealthView data={loaded.health} /> : tab === "moderation" ? <ModerationView permissions={permissions} items={loaded.cases} assignees={loaded.assignees} viewerId={loaded.viewerId} canReassign={loaded.canReassign} canEnforce={loaded.canEnforce} canFilterByAssignee={loaded.canFilterByAssignee} canManage={permissions.includes("moderation.manage")} myWorkload={loaded.myWorkload} myHistory={loaded.myHistory} onUpdated={refreshTab} /> : <AuditView items={loaded.audits} filters={auditFilters} pagination={loaded.auditPagination} onFiltersChange={updateAuditFilters} />}</div> : null}
  </section>;
}

function Nav({ active, onClick, icon: Icon, children, expandable = false, expanded = false, primary = false, description }: { active: boolean; onClick: () => void; icon: typeof Activity; children: React.ReactNode; expandable?: boolean; expanded?: boolean; primary?: boolean; description?: string }) { return <button onClick={onClick} aria-expanded={expandable ? expanded : undefined} className={`group flex cursor-pointer items-center gap-3 transition-colors ${primary ? "w-full max-w-[300px] rounded-2xl p-2 text-left hover:bg-accent" : "self-start rounded-xl px-4 py-2.5 text-sm"} ${active ? primary ? "text-primary" : "bg-primary font-semibold text-primary-foreground hover:bg-primary/90" : primary ? "text-foreground" : "text-muted-foreground hover:bg-accent"}`}><Icon className={`h-4 w-4 shrink-0 ${active && !primary ? "" : "text-primary"}`} /><span className="min-w-0 flex-1">{primary ? <><span className="block font-semibold">{children}</span><span className="mt-1 block text-xs text-muted-foreground">{description}</span></> : children}</span>{expandable ? <ChevronDown className={`h-5 w-5 shrink-0 text-primary transition-all duration-300 group-hover:text-primary ${expanded ? "rotate-180" : ""}`} /> : null}</button>; }
function HealthView({ data }: { data: Health }) {
  const [queue, setQueue] = useState<OfferQueue | null>(null);
  const metrics = data.metrics;
  const cards = [
    ["Yeni kullanıcı", metrics.newUsers],
    ["Gönderilen teklif", metrics.offers],
    ["Aktif satıcı", metrics.activeSellers],
    ["Açık vaka", metrics.openCases],
    ["Başarısız ödeme", metrics.failedBilling],
  ] as const;
  return <>
    <OfferPerformancePanel data={data} queue={queue} onQueueChange={setQueue} />
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Platform özeti</h3>
      <Link href="/admin/health" prefetch={false} className="text-sm font-medium text-primary hover:underline">
        Dönemi değiştir ve diğer göstergeleri incele →
      </Link>
    </div>
    <div className="mt-3 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {cards.map(([label, value]) => <MetricCard key={label} label={label} value={value} />)}
    </div>
  </>;
}

function formatElapsed(hours: number) { if (hours < 0) return "—"; if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} dk`; if (hours < 24) return `${Math.round(hours)} sa`; return `${Math.round(hours / 24)} gün`; }

function SubjectLink({ permissions, item }: { permissions: Permission[]; item: Case }) {
  const href = moderationSubjectHref(permissions, item);
  return href && <Link href={href} prefetch={false} className="ml-3 text-sm font-semibold text-primary hover:underline">
    {item.subjectType === "REQUEST" ? "Talebi aç" : "Teklifi aç"}
  </Link>;
}

function ModerationView({ permissions, items, assignees, viewerId, canReassign, canEnforce, canFilterByAssignee, canManage, myWorkload, myHistory, onUpdated }: { permissions: Permission[]; items: Case[]; assignees: Assignee[]; viewerId: string | null; canReassign: boolean; canEnforce: boolean; canFilterByAssignee: boolean; canManage: boolean; myWorkload: MyWorkload; myHistory: MyHistory[]; onUpdated: () => void }) {
  const [selected, setSelected] = useState<Case | null>(null);
  const [pending, setPending] = useState<{ item: Case; status?: string; enforcement?: Enforcement } | null>(null);
  const [note, setNote] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [busy, setBusy] = useState(false);
  const currentMinute = useSyncExternalStore(subscribeToMinute, getMinuteSnapshot, getServerMinuteSnapshot);
  const now = currentMinute * 60_000;
  const [filter, setFilter] = useState("OPEN");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [complaintOnly, setComplaintOnly] = useState(false);
  const ageHours = (item: Case) => (now - new Date(item.createdAt).getTime()) / 3600000;
  const staleHours = (item: Case) => (now - new Date(item.updatedAt).getTime()) / 3600000;
  const statusFilteredItems = filter === "ALL" ? items : filter === "MINE" ? items.filter((item) => item.assignee?.id === viewerId) : filter === "UNASSIGNED" ? items.filter((item) => !item.assignee && !["RESOLVED", "DISMISSED"].includes(item.status)) : filter === "STALE" ? items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status) && staleHours(item) >= 4) : filter === "OVERDUE" ? items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status) && item.sla.breached) : items.filter((item) => item.status === filter);
  const assigneeFilteredItems = assigneeFilter === "" ? statusFilteredItems : assigneeFilter === "UNASSIGNED" ? statusFilteredItems.filter((item) => !item.assignee) : statusFilteredItems.filter((item) => item.assignee?.id === assigneeFilter);
  const visibleItems = assigneeFilteredItems.filter((item) => !isPendingReviewCase(item) && (!priorityFilter || item.priority === priorityFilter) && (!complaintOnly || item.isComplaint));
  const update = useCallback(async () => {
    if (!pending || note.trim().length < 5) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pending.item.id, status: pending.status, priority: pending.item.priority, enforcement: pending.enforcement, resolutionNote: note.trim() }) });
      if (response.ok) { setPending(null); setNote(""); setSelected(null); onUpdated(); }
    } finally { setBusy(false); }
  }, [pending, note, onUpdated]);
  const saveInternalNote = useCallback(async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id, internalNote }) });
      if (response.ok) { setSelected((current) => current ? { ...current, internalNote: internalNote.trim() || null } : null); onUpdated(); }
    } finally { setBusy(false); }
  }, [internalNote, onUpdated, selected]);
  const showContact = useCallback(async (caseId: string, userId: string) => { const response = await fetch(`/api/admin/moderation/contact?caseId=${encodeURIComponent(caseId)}&userId=${encodeURIComponent(userId)}`); const data = await response.json(); if (response.ok) window.alert(`${data.user.name ?? "Kullanıcı"}\nE-posta: ${data.user.email ?? "Belirtilmemiş"}\nTelefon: ${data.user.phone ?? "Belirtilmemiş"}`); }, []);
  return <>
    <ReviewHoldQueue items={items} canDecide={canManage && canEnforce} onUpdated={onUpdated} />
    <ModerationOperationalTools items={visibleItems} canManage={canManage} onUpdated={onUpdated} />
    <h3 className="text-xl font-semibold">Moderasyon kuyruğu</h3><SupportRequestLookup /><section className="mt-5 grid gap-4 xl:grid-cols-[1fr_1.2fr]"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-sky-700">İş yüküm</p><div className="mt-3 grid gap-2 sm:grid-cols-4"><MetricCard label="Açık" value={myWorkload.open} description="Üzerimdeki yeni kayıt." /><MetricCard label="İncelemede" value={myWorkload.investigating} description="Aktif takipte." /><MetricCard label="Aktif toplam" value={myWorkload.totalActive} description="Kapatılmamış kayıt." /><MetricCard label="7 günde kapattım" value={myWorkload.closedLastWeek} description="Sonuçlanan kayıt." /></div></div><div className="rounded-2xl border border-sky-200 bg-sky-50 p-4"><p className="text-xs font-semibold uppercase tracking-[.16em] text-sky-700">Son işlemlerim</p><div className="mt-3 space-y-2">{myHistory.length ? myHistory.slice(0, 4).map((entry) => <div key={entry.id} className="flex items-start justify-between gap-3 text-sm"><p className="line-clamp-2 text-muted-foreground">{entry.reason}</p><time className="shrink-0 text-[11px] text-muted-foreground">{new Date(entry.createdAt).toLocaleString("tr-TR")}</time></div>) : <p className="text-sm text-muted-foreground">Henüz moderasyon işlemi yok.</p>}</div></div></section><div className="mt-4 flex gap-2"><button type="button" onClick={() => setFilter("OPEN")} className={`rounded-xl px-3 py-2 text-xs ${filter === "OPEN" ? "bg-primary text-primary-foreground" : "border border-border"}`}>Tüm açıklar</button><button type="button" onClick={() => setFilter("MINE")} className={`rounded-xl px-3 py-2 text-xs ${filter === "MINE" ? "bg-primary text-primary-foreground" : "border border-border"}`}>Bana atananlar</button></div><div className="mt-4 grid gap-2 sm:grid-cols-4"><MetricCard label="Atanmamış" value={items.filter((item) => !item.assignee && !["RESOLVED", "DISMISSED"].includes(item.status)).length} description="Sahiplenilmemiş açık kayıt." /><MetricCard label="İlerleme bekliyor" value={items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status) && staleHours(item) >= 4).length} description="4 saattir aksiyon yok." /><MetricCard label="24 saati aşan" value={items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status) && ageHours(item) >= 24).length} description="Öncelikli takip." /><MetricCard label="Sonuçlanmamış" value={items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status)).length} description="Açık toplam kayıt." /></div>
    <div className="mt-5 flex flex-wrap gap-2"><select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"><option value="OPEN">Açık</option><option value="UNASSIGNED">Atanmamış</option><option value="INVESTIGATING">İncelemede</option><option value="STALE">4 saattir ilerlemeyen</option><option value="OVERDUE">24 saati aşan</option><option value="RESOLVED">Çözüldü</option><option value="DISMISSED">Kapatıldı</option><option value="ALL">Tümü</option></select><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"><option value="">Tüm öncelikler</option><option value="LOW">Düşük</option><option value="MEDIUM">Orta</option><option value="HIGH">Yüksek</option><option value="CRITICAL">Kritik</option></select><label className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs text-foreground"><input type="checkbox" checked={complaintOnly} onChange={(event) => setComplaintOnly(event.target.checked)} />Yalnız şikayetler</label>{canFilterByAssignee ? <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"><option value="">Tüm atanan kullanıcılar</option><option value="UNASSIGNED">Atanmamış</option>{assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name ?? assignee.email}{assignee.platformRole === "ADMIN" ? " · Admin" : ""}</option>)}</select> : null}</div>
    <div className="mt-3 space-y-3">{visibleItems.length ? visibleItems.map(item => <div key={item.id} className="rounded-2xl border border-border bg-muted p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">{item.subjectType === "REQUEST" ? "Talep" : item.subjectType === "OFFER" ? "Teklif" : item.subjectType} · {item.subjectId}</p>
          <p className="mt-1 font-semibold">{item.isComplaint ? `Şikâyet #${item.complaintNumber ?? "—"}` : item.category}</p>
          <p className="mt-2 text-sm text-muted-foreground">{item.summary}</p><p className="mt-2 text-xs text-muted-foreground">Bildiren: {item.reporter ? <button type="button" onClick={() => void showContact(item.id, item.reporter!.id)} className="font-semibold text-primary underline-offset-2 hover:underline">{item.reporter.name ?? item.reporter.email}</button> : "Bilinmiyor"} · Şikayet edilen: {item.targetUser ? <button type="button" onClick={() => void showContact(item.id, item.targetUser!.id)} className="font-semibold text-primary underline-offset-2 hover:underline">{item.targetUser.name ?? item.targetUser.email}</button> : "Talep/teklif içeriği"}</p><p className="mt-2 text-xs text-muted-foreground">Takip eden: <span className="font-semibold text-sky-700">{item.assignee ? roleLabel(item.assignee.platformRole) : "Atanmamış"}</span></p><button type="button" onClick={() => { setSelected(item); setInternalNote(item.internalNote ?? ""); }} className="mt-3 rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:bg-accent hover:text-foreground active:translate-y-0 active:scale-95">{item.isComplaint ? "Şikâyet detayı" : "Kayıt detayı"}</button>
          <SubjectLink permissions={permissions} item={item} />
          <p className="mt-2 text-[11px] text-muted-foreground">Açılış: {formatElapsed(ageHours(item))} · Son işlem: {formatElapsed(staleHours(item))} önce</p></div>
        <div className="text-right"><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-700">{item.priority}</span><p className="mt-2 text-xs text-muted-foreground">{item.status}</p></div>
      </div>
      {canManage && !["RESOLVED", "DISMISSED"].includes(item.status) && <div className="mt-4 flex flex-wrap gap-2">{!item.assignee && <button onClick={() => void fetch("/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, assigneeId: "self" }) }).then(() => onUpdated())} className="rounded-xl border border-primary/25 px-3 py-2 text-xs text-primary transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:bg-accent hover:shadow-lg hover:shadow-emerald-300/10 active:translate-y-0 active:scale-95">Üzerime al</button>}{canReassign && <select value={item.assignee?.id ?? ""} onChange={(event) => void fetch("/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, assigneeId: event.target.value || null }) }).then(() => onUpdated())} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"><option value="">Atama yok</option>{assignees.map((assignee) => <option key={assignee.id} value={assignee.id}>{assignee.name ?? assignee.email}{assignee.platformRole === "ADMIN" ? " · Admin" : ""}</option>)}</select>}{["INVESTIGATING", "RESOLVED", "DISMISSED"].map(status => <button key={status} onClick={() => { setPending({ item, status }); setNote(""); }} className="rounded-xl border border-border px-3 py-2 text-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:bg-accent hover:shadow-lg hover:shadow-transparent active:translate-y-0 active:scale-95">{status === "INVESTIGATING" ? "İncelemede" : status === "RESOLVED" ? "Çözüldü" : "Kapat"}</button>)}{canEnforce && <><span className="basis-full" />{item.contentModeration?.isModerationHidden ? <button onClick={() => { setPending({ item, enforcement: "RESTORE_CONTENT" }); setNote(""); }} className="rounded-xl border border-sky-200 px-3 py-2 text-xs text-sky-700 transition hover:bg-sky-50">Yayına geri al</button> : <button onClick={() => { setPending({ item, enforcement: "HIDE_CONTENT" }); setNote(""); }} className="rounded-xl border border-rose-200 px-3 py-2 text-xs text-rose-700 transition hover:bg-rose-50">{item.subjectType === "OFFER" ? "Teklifi gizle" : "Talebi gizle"}</button>}{item.targetUser?.moderationRestrictedUntil && new Date(item.targetUser.moderationRestrictedUntil) > new Date() ? <button onClick={() => { setPending({ item, enforcement: "LIFT_RESTRICTION" }); setNote(""); }} className="rounded-xl border border-sky-200 px-3 py-2 text-xs text-sky-700 transition hover:bg-sky-50">Kısıtlamayı kaldır</button> : <><button onClick={() => { setPending({ item, enforcement: "WARN_USER" }); setNote(""); }} className="rounded-xl border border-amber-200 px-3 py-2 text-xs text-amber-700 transition hover:bg-amber-50">İhtar gönder</button><button onClick={() => { setPending({ item, enforcement: "RESTRICT_24H" }); setNote(""); }} className="rounded-xl border border-rose-200 px-3 py-2 text-xs text-rose-700 transition hover:bg-rose-50">24 sa. kısıtla</button><button onClick={() => { setPending({ item, enforcement: "RESTRICT_7D" }); setNote(""); }} className="rounded-xl border border-rose-200 px-3 py-2 text-xs text-rose-700 transition hover:bg-rose-50">7 gün kısıtla</button></>}</>}</div>}
    </div>) : <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Açık moderasyon kaydı yok.</p>}</div>
    {selected && <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70 p-4" onMouseDown={event => { if (event.currentTarget === event.target) setSelected(null); }}><div role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-6"><div className="flex items-start justify-between"><div><p className="text-xs uppercase tracking-[.16em] text-rose-700">{selected.isComplaint ? `Şikayet #${selected.complaintNumber ?? "—"}` : "Moderasyon kaydı"}</p><h4 className="mt-2 text-xl font-semibold">{selected.summary}</h4></div><button onClick={() => setSelected(null)} className="rounded-xl border border-border p-2"><X className="h-4 w-4" /></button></div><div className="mt-5 rounded-2xl bg-muted p-4 text-sm leading-6 text-foreground">{selected.details ?? "Detay açıklaması yok."}</div><div className="mt-4"><label className="text-xs font-semibold text-sky-700">Yalnız Support notu</label><textarea value={internalNote} onChange={(event) => setInternalNote(event.target.value)} rows={3} className="mt-2 w-full resize-none rounded-xl border border-sky-200 bg-muted p-3 text-sm" placeholder="Kullanıcıya görünmez." /><button type="button" disabled={busy} onClick={() => void saveInternalNote()} className="mt-2 rounded-xl border border-sky-200 px-3 py-2 text-xs text-sky-700 disabled:opacity-50">Notu kaydet</button></div>{selected.internalNote ? <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-700"><span className="font-semibold">Kaydedilmiş not:</span> {selected.internalNote}</div> : null}{selected.resolutionNote ? <div className="mt-4 rounded-2xl border border-primary/25 bg-accent p-4 text-sm text-primary"><span className="font-semibold">Çözüm notu:</span> {selected.resolutionNote}</div> : null}</div></div>}
    {pending && <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/70 p-4" onMouseDown={event => { if (event.currentTarget === event.target) setPending(null); }}><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-xl border border-border bg-card p-6"><div className="flex items-start justify-between"><div><p className="text-xs uppercase tracking-[.16em] text-amber-700">Moderasyon işlemi</p><h4 className="mt-2 text-xl font-semibold">Gerekçe ve çözüm notu</h4><p className="mt-2 text-sm text-muted-foreground">{pending.enforcement ? ({ HIDE_CONTENT: "İçeriği yayından kaldır", RESTORE_CONTENT: "İçeriği yeniden yayına al", WARN_USER: "Kullanıcıya ihtar gönder", RESTRICT_24H: "Kullanıcıyı 24 saat kısıtla", RESTRICT_7D: "Kullanıcıyı 7 gün kısıtla", LIFT_RESTRICTION: "Kullanıcı kısıtlamasını kaldır" } as Record<Enforcement, string>)[pending.enforcement] : `Yeni durum: ${pending.status}`}</p></div><button onClick={() => setPending(null)} className="rounded-xl border border-border p-2"><X className="h-4 w-4" /></button></div><textarea autoFocus rows={4} value={note} onChange={event => setNote(event.target.value)} className="mt-5 w-full resize-none rounded-2xl border border-border bg-muted p-4 text-sm" placeholder="İşlemin gerekçesi (kullanıcıya bildirilecek)" /><div className="mt-4 flex justify-end gap-2"><button onClick={() => setPending(null)} className="rounded-xl border border-border px-4 py-2.5 text-sm">Vazgeç</button><button disabled={busy || note.trim().length < 5} onClick={() => void update()} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Kaydet</button></div></div></div>}
  </>;
}

function ModerationOperationalTools({ items, canManage, onUpdated }: { items: Case[]; canManage: boolean; onUpdated: () => void }) {
  const [markedIds, setMarkedIds] = useState<string[]>([]);
  const [detailId, setDetailId] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = items.find((item) => item.id === detailId) ?? null;
  const openCases = items.filter((item) => !["RESOLVED", "DISMISSED"].includes(item.status));
  const breachedCount = openCases.filter((item) => item.sla.breached).length;
  const attachmentUrls = Array.isArray(selected?.attachmentUrls) ? selected.attachmentUrls.filter((item): item is string => typeof item === "string") : [];
  const toggle = (id: string) => setMarkedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const applyBulk = async (payload: Record<string, string>) => {
    if (!markedIds.length) return;
    setBusy(true);
    try {
      await Promise.all(markedIds.map((id) => fetch("/api/admin/moderation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...payload }) })));
      setMarkedIds([]);
      onUpdated();
    } finally { setBusy(false); }
  };
  return <section className="mb-5 rounded-2xl border border-sky-200 bg-sky-50 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-sky-700">Operasyon araçları</p><p className="mt-1 text-sm text-muted-foreground">SLA, ekler, kullanıcı yaptırım geçmişi ve toplu takip.</p></div><div className={`rounded-xl px-3 py-2 text-xs font-semibold ${breachedCount ? "bg-rose-50 text-rose-700" : "bg-accent text-primary"}`}>{breachedCount ? `${breachedCount} kayıt SLA süresini aştı` : "Açık kayıtlarda SLA ihlali yok"}</div></div>
    {canManage && openCases.length ? <div className="mt-4 rounded-xl border border-border p-3"><p className="text-xs text-muted-foreground">Toplu takip için kayıt seçin</p><div className="mt-2 flex max-h-32 flex-wrap gap-2 overflow-y-auto">{openCases.map((item) => <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-muted px-2.5 py-2 text-xs"><input type="checkbox" checked={markedIds.includes(item.id)} onChange={() => toggle(item.id)} />{item.isComplaint ? `Şikayet #${item.complaintNumber ?? "—"}` : item.summary}</label>)}</div>{markedIds.length ? <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void applyBulk({ assigneeId: "self" })} className="rounded-xl border border-primary/25 px-3 py-2 text-xs text-primary disabled:opacity-50">Seçilenleri üzerime al</button><button type="button" disabled={busy} onClick={() => void applyBulk({ status: "INVESTIGATING", resolutionNote: "Toplu olarak incelemeye alındı." })} className="rounded-xl border border-border px-3 py-2 text-xs disabled:opacity-50">Seçilenleri incelemeye al</button><button type="button" disabled={busy} onClick={() => { const reason = window.prompt("Seçilen kayıtları kapatma gerekçesi:"); if (reason?.trim() && reason.trim().length >= 5) void applyBulk({ status: "DISMISSED", resolutionNote: reason.trim() }); }} className="rounded-xl border border-rose-200 px-3 py-2 text-xs text-rose-700 disabled:opacity-50">Seçilenleri kapat</button><button type="button" onClick={() => setMarkedIds([])} className="px-2 text-xs text-muted-foreground">Temizle</button></div> : null}</div> : null}
    <div className="mt-4"><label className="text-xs text-muted-foreground">Ekler ve yaptırım geçmişi</label><select value={detailId} onChange={(event) => setDetailId(event.target.value)} className="mt-2 w-full rounded-xl border border-border bg-muted px-3 py-2 text-sm"><option value="">Bir moderasyon kaydı seçin</option>{items.map((item) => <option key={item.id} value={item.id}>{item.isComplaint ? `Şikayet #${item.complaintNumber ?? "—"}` : item.summary} · {item.priority}</option>)}</select></div>
    {selected ? <div className="mt-4 grid gap-4 lg:grid-cols-2"><div className="rounded-xl border border-border bg-muted p-3"><p className="text-xs font-semibold text-muted-foreground">Şikayet ekleri</p>{attachmentUrls.length ? <div className="mt-3 grid grid-cols-3 gap-2">{attachmentUrls.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-lg border border-border"><Image src={url} alt={`Şikayet eki ${index + 1}`} width={220} height={160} unoptimized className="h-20 w-full object-cover" /></a>)}</div> : <p className="mt-2 text-xs text-muted-foreground">Ekli fotoğraf yok.</p>}<p className={`mt-3 text-xs ${selected.sla.breached ? "text-rose-700" : "text-primary"}`}>{selected.sla.breached ? `${selected.sla.targetHours} saatlik SLA hedefi aşıldı.` : `SLA bitimine yaklaşık ${formatElapsed(selected.sla.remainingMinutes / 60)} kaldı.`}</p></div><div className="rounded-xl border border-border bg-muted p-3"><p className="text-xs font-semibold text-muted-foreground">Kullanıcının yaptırım geçmişi</p>{selected.targetUserModerationHistory.length ? <div className="mt-2 space-y-2">{selected.targetUserModerationHistory.map((entry) => <div key={entry.id} className="border-l border-amber-200 pl-2 text-xs text-muted-foreground"><p>{entry.reason}</p><p className="mt-1 text-muted-foreground">{entry.actor.name ?? entry.actor.email ?? "Yönetici"} · {new Date(entry.createdAt).toLocaleString("tr-TR")}</p></div>)}</div> : <p className="mt-2 text-xs text-muted-foreground">Bu kullanıcı için önceki yaptırım kaydı yok.</p>}</div></div> : null}
  </section>;
}

function roleLabel(role: string) { return ({ SUPPORT: "Support", MODERATOR: "Moderatör", ANALYST: "Analist", ADMIN: "Admin", SUPER_ADMIN: "Süper Admin" } as Record<string, string>)[role] ?? role; }

function AuditView({ items, filters, pagination, onFiltersChange }: { items: Audit[]; filters: AuditFilters; pagination: AuditPagination; onFiltersChange: (patch: Partial<AuditFilters>) => void }) {
  const [query, setQuery] = useState(filters.q);
  return <><div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-xl font-semibold">Değiştirilemez denetim kayıtları</h3><p className="mt-1 text-sm text-muted-foreground">{pagination.total} kayıt; işlem, kullanıcı ve gerekçeye göre arayın.</p></div></div><div className="mt-5 flex flex-wrap gap-2 rounded-2xl border border-border bg-muted p-3"><select value={filters.days} onChange={event => onFiltersChange({ days: event.target.value as AuditFilters["days"] })} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs"><option value="7">Son 7 gün</option><option value="30">Son 30 gün</option><option value="90">Son 90 gün</option><option value="all">Tüm zamanlar</option></select><select value={filters.action} onChange={event => onFiltersChange({ action: event.target.value })} className="rounded-xl border border-border bg-muted px-3 py-2 text-xs"><option value="">Tüm işlemler</option><option value="USER_UPDATED">Kullanıcı güncelleme</option><option value="ROLE_CHANGED">Rol değişikliği</option><option value="ACCOUNT_STATUS_CHANGED">Hesap durumu</option><option value="PLAN_CHANGED">Plan değişikliği</option><option value="CREDIT_CHANGED">Kredi değişikliği</option><option value="SENSITIVE_DATA_VIEWED">Hassas veri görüntüleme</option><option value="MFA_ENABLED">MFA açıldı</option><option value="MFA_DISABLED">MFA sıfırlandı</option><option value="MODERATION_CASE_UPDATED">Moderasyon işlemi</option><option value="DATA_EXPORTED">CSV dışa aktarma</option></select><div className="flex min-w-[230px] flex-1 items-center gap-2 rounded-xl border border-border bg-muted px-3"><Search className="h-4 w-4 text-muted-foreground" /><input value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") onFiltersChange({ q: query.trim() }); }} placeholder="Kullanıcı, üye no veya gerekçe" className="w-full bg-transparent py-2 text-xs outline-none placeholder:text-muted-foreground" /><button type="button" onClick={() => onFiltersChange({ q: query.trim() })} className="text-xs font-semibold text-primary">Ara</button></div></div><div className="mt-5 space-y-2">{items.length ? items.map(item => <div key={item.id} className="grid gap-2 rounded-2xl border border-border bg-muted p-4 sm:grid-cols-[180px_1fr_180px]"><div><p className="text-xs font-semibold text-primary">{item.action}</p><p className="mt-1 text-[11px] text-muted-foreground">{new Date(item.createdAt).toLocaleString("tr-TR")}</p></div><div><p className="text-sm">{item.reason}</p><p className="mt-1 text-xs text-muted-foreground">Hedef: {item.targetUser?.name ?? item.targetUser?.email ?? "Sistem"}{item.targetUser?.membershipNumber ? ` · ${item.targetUser.membershipNumber}` : ""}</p></div><p className="text-xs text-muted-foreground sm:text-right">{item.actor.name ?? item.actor.email}</p></div>) : <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Bu filtrede denetim kaydı yok.</p>}</div><div className="mt-5 flex items-center justify-end gap-3"><button type="button" disabled={pagination.page <= 1} onClick={() => onFiltersChange({ page: pagination.page - 1 })} className="rounded-xl border border-border p-2 disabled:opacity-35"><ChevronLeft className="h-4 w-4" /></button><span className="text-xs text-muted-foreground">Sayfa {pagination.page} / {pagination.totalPages}</span><button type="button" disabled={pagination.page >= pagination.totalPages} onClick={() => onFiltersChange({ page: pagination.page + 1 })} className="rounded-xl border border-border p-2 disabled:opacity-35"><ChevronRight className="h-4 w-4" /></button></div></>;
}
