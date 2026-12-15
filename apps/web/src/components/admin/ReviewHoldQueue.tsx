"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { foldAdminSearch } from "@/lib/admin-navigation";
import { ArrowRight, Clock3, Loader2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { isPendingReviewCase } from "@/lib/request/review-hold";
import { reviewReasonsFor } from "@/lib/request/review-hold-reasons";
import { requiresCategoryChoice } from "@/lib/request/review-correction";
import { formatRequestNumber } from "@/lib/request-number";
import type { ReviewDetail } from "@/app/api/admin/moderation/review/[caseId]/route";
import { ReviewDecision } from "./ReviewDecision";

type ReviewCase = {
  id: string; subjectId: string; subjectType: string; status: string; summary: string;
  category?: string; isComplaint?: boolean;
  createdAt: string; priority: string; details?: string | null;
  contentModeration: {
    title?: string; status?: string; moderationHiddenById?: string | null;
    requestNumber?: number | null; category?: ReviewDetail["category"];
  } | null;
  sla: { dueAt: string; breached: boolean };
};

const when = (date: string) => new Date(date).toLocaleString("tr-TR", {
  timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short",
});
const titleOf = (item: ReviewCase) => item.contentModeration?.title || item.summary;
function categoryNeeded(item: ReviewCase) {
  const category = item.contentModeration?.category;
  return category && requiresCategoryChoice(item.details ?? null, category);
}

function ReviewLoader({ item, canDecide, onSaved, onBusy, close }: {
  item: ReviewCase; canDecide: boolean; onSaved: (message: string, learning?: boolean) => void;
  onBusy: (state: boolean) => void; close: () => void;
}) {
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/moderation/review/" + encodeURIComponent(item.id), { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.ok || data.detail?.id !== item.subjectId) {
          throw new Error(data.message || "Kayıt değişti. Listeyi yenileyin.");
        }
        if (!controller.signal.aborted) setDetail(data.detail);
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(failure instanceof Error && !(failure instanceof SyntaxError) && !(failure instanceof TypeError)
          ? failure.message : "Talep yüklenemedi. Bağlantınızı kontrol edin.");
      });
    return () => controller.abort();
  }, [item.id, item.subjectId, retry]);

  if (error) return <div role="alert" className="space-y-3 p-5">
    <p>{error}</p>
    <Button variant="outline" onClick={() => { setError(""); setRetry(n => n + 1); }}>Tekrar dene</Button>
    <Button variant="ghost" onClick={close}>Listeye dön</Button>
  </div>;
  if (!detail) return <p role="status" className="flex items-center gap-2 p-6"><Loader2 className="size-4 animate-spin" />Talep yükleniyor…</p>;
  return <ReviewDecision detail={detail} caseId={item.id} canDecide={canDecide} onSaved={onSaved} onBusy={onBusy} />;
}

export function ReviewHoldQueue({ items, canDecide, onUpdated, requestId }: { requestId?: string; items: ReviewCase[]; canDecide: boolean; onUpdated: () => void }) {
  const router = useRouter();
  const [selected, setSelected] = useState<ReviewCase | null>(() =>
    requestId ? items.find(item => item.subjectId === requestId && isPendingReviewCase(item)) ?? null : null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; learning: boolean } | null>(null);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const pending = items.filter(isPendingReviewCase).sort((a,b) => a.sla.dueAt.localeCompare(b.sla.dueAt));
  const needle = foldAdminSearch(query.trim());
  const shown = pending.filter(item => {
    if (filter === "late" && !item.sla.breached) return false;
    if (filter === "category" && !categoryNeeded(item)) return false;
    return [titleOf(item), formatRequestNumber(item.contentModeration?.requestNumber), item.contentModeration?.category?.name]
      .some(text => foldAdminSearch(text ?? "").includes(needle));
  });
  const overdue = pending.filter(item => item.sla.breached).length;
  function saved(message: string, learning = false) {
    trigger.current = null;
    setNotice({ message, learning });
    setSelected(null);
    onUpdated();
    router.refresh();
  }
  return <section aria-labelledby="review-queue-title" className="mb-8 min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="review-queue-title" tabIndex={-1} ref={heading} className="text-2xl font-semibold tracking-tight">Yayın bekleyen talepler</h2>
        <p className="mt-1 text-sm text-muted-foreground">Tedarikçiler yalnızca onayladığınız talepleri görür.</p>
      </div>
      <Button variant="outline" onClick={() => { setNotice(null); onUpdated(); }}><RefreshCw />Yenile</Button>
    </div>
    {notice && <p role="status" className="mt-4 rounded-xl bg-accent px-4 py-3 text-sm text-primary">{notice.message}
      {notice.learning && <Link className="ml-2 font-medium underline" href="/admin/ogrenme">Öğrenme listesini aç</Link>}
    </p>}
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="İnceleme filtresi" className="flex flex-wrap gap-1">
        {[["all", "Tümü", pending.length], ["late", "Geciken", overdue], ["category", "Kategori gerekli", pending.filter(categoryNeeded).length]].map(([key,label,count]) =>
          <button key={key} type="button" onClick={() => setFilter(String(key))} aria-pressed={filter === key}
            className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-foreground aria-pressed:text-card">
            {label} <span className="ml-1 tabular-nums">{count}</span>
          </button>)}
      </div>
      <label className="flex min-h-10 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-card px-3 sm:w-72">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input type="search" aria-label="Talep ara" placeholder="Başlık, kategori veya talep no" className="min-w-0 flex-1 bg-transparent py-2 text-sm" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
    </div>
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {shown.map(item => {
        const category = item.contentModeration?.category;
        const reason = reviewReasonsFor(item.details)[0];
        return <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div className="min-w-0 flex-1 basis-72 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{formatRequestNumber(item.contentModeration?.requestNumber)}</span>
              <span>{when(item.createdAt)}</span>
              {item.sla.breached && <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-1 font-medium text-rose-800"><Clock3 size={13} />Gecikti</span>}
            </div>
            <h3 className="mt-2 text-base font-semibold">{titleOf(item)}</h3>
            <p data-testid="review-hold-reasons" className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {category && !category.isActive ? "Kayıtlı kategori kapalı. Aktif bir kategori seçin." :
                categoryNeeded(item) ? "Kategori bulunamadı. Talebe uygun bir kategori seçin." :
                reason || "Yayın öncesinde talep metnini kontrol edin."}
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-4 sm:w-auto sm:gap-6">
            <p className="text-xs text-muted-foreground">İnceleme hedefi<span className="mt-1 block font-medium text-foreground">{when(item.sla.dueAt)}</span></p>
            <Button aria-label={titleOf(item) + " talebini incele"} onClick={event => { trigger.current = event.currentTarget; setNotice(null); setSelected(item); }}>
              İncele <ArrowRight />
            </Button>
          </div>
        </article>;
      })}
      {!shown.length && <p className="p-6 text-sm text-muted-foreground">{pending.length ? "Bu arama ve filtreyle eşleşen talep yok." : "Yayın kararı bekleyen talep yok."}</p>}
    </div>
    <Sheet open={!!selected} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
      <SheetContent showCloseButton={!busy} className="admin-signature w-full gap-0 sm:max-w-2xl"
        onCloseAutoFocus={event => { event.preventDefault(); (trigger.current?.isConnected ? trigger.current : heading.current)?.focus(); }}>
        <SheetHeader className="shrink-0 border-b border-border bg-card px-5 pr-12">
          <SheetTitle className="text-lg">Talebi incele</SheetTitle>
          <SheetDescription>{formatRequestNumber(selected?.contentModeration?.requestNumber)} · Yayın bekliyor</SheetDescription>
        </SheetHeader>
        {selected && <ReviewLoader key={selected.id} item={selected} canDecide={canDecide} onSaved={saved} onBusy={setBusy} close={() => setSelected(null)} />}
      </SheetContent>
    </Sheet>
  </section>;
}
