"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2, PencilLine } from "lucide-react";
import type { ReviewDetail } from "@/app/api/admin/moderation/review/[caseId]/route";
import { Button } from "@/components/ui/button";
import { REVIEW_LIMITS, type ReviewCorrection } from "@/lib/request/review-correction";
import { reviewLearningTerm } from "@/lib/request/review-learning";
import { reviewReasonsFor } from "@/lib/request/review-hold-reasons";
import { requestMediaSrc } from "@/lib/request/request-media";

type Content = NonNullable<ReviewDetail["content"]>;
type Stage = "inspect" | "APPROVE" | "REJECT";
const box = "rounded-xl border border-border bg-card p-4";
const field = "mt-1.5 block w-full min-w-0 rounded-lg border border-input bg-white px-3 py-2.5 text-sm font-normal text-foreground";
const body = "mt-1.5 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]";
const label = "text-xs font-medium text-muted-foreground";

function budget({ budgetMin: min, budgetMax: max, currency }: Content) {
  const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency, minimumFractionDigits: 0 });
  if (min && max) return min === max ? money.format(+min) : money.format(+min) + " – " + money.format(+max);
  if (min) return "En az " + money.format(+min);
  if (max) return "En fazla " + money.format(+max);
  return "Belirtilmedi";
}

function Original({ content, id }: { content: Content; id: string }) {
  const info = [
    ["Talep sahibi", [content.owner, content.company].filter(Boolean).join(" · ")],
    ["Konum", content.location], ["Bütçe", budget(content)],
    ["Son tarih", content.deadline && new Date(content.deadline).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium" })],
    ...content.fields.map(f => [f.label, f.value]),
  ];
  return <section className={box}>
    <h3 className="font-semibold">Kullanıcının yazdığı metin {content.urgent && <span className="text-rose-700">· Acil</span>}</h3>
    <p className={body}>{content.rawInput || "Bu kayıt için ilk metin saklanmamış."}</p>
    {content.description && content.description !== content.rawInput && content.description !== content.professionalDescription &&
      <><p className={label + " mt-3"}>Kayıtlı açıklama</p><p className={body}>{content.description}</p></>}
    <dl className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
      {info.map(([key, value], i) => <div key={i} className="min-w-0"><dt className={label}>{key}</dt><dd className="mt-0.5 font-medium">{value || "Belirtilmedi"}</dd></div>)}
    </dl>
    {content.media.map((m,i) => <a key={m.id} target="_blank" rel="noopener noreferrer" className="mt-3 block text-primary underline" href={requestMediaSrc(id,m.id)}>
      {m.isCover ? "Kapak görselini aç" : "Ek görseli aç · " + (i+1)}
    </a>)}
  </section>;
}

function Difference({ name, before, after }: { name: string; before: string; after: string }) {
  return <div className="min-w-0">
    <p className={label}>{name}</p>
    {before !== after && <div className="mt-1 rounded-lg bg-rose-50 p-2 text-rose-900">
      <p className="text-xs font-medium">Önceki</p><p className="whitespace-pre-wrap">{before || "Belirtilmedi"}</p>
    </div>}
    <div className={before !== after ? "mt-2 rounded-lg bg-accent p-2" : "mt-1"}>
      {before !== after && <p className="text-xs font-medium text-primary">Yeni</p>}
      <p className="whitespace-pre-wrap">{after}</p>
    </div>
  </div>;
}

export function ReviewDecision({ detail, caseId, canDecide, onSaved, onBusy }: {
  detail: ReviewDetail; caseId: string; canDecide: boolean; onSaved: (message: string, learning?: boolean) => void; onBusy: (busy: boolean) => void;
}) {
  const { content, category, categories, needsCategory } = detail;
  const canEdit = !!content && canDecide;
  const initialSlug = needsCategory ? "" : category.slug;
  const original = content?.professionalDescription || content?.description || "";
  const [slug, setSlug] = useState(initialSlug);
  const [title, setTitle] = useState(detail.title);
  const [description, setDescription] = useState(original);
  const [stage, setStage] = useState<Stage>("inspect");
  const [suggest, setSuggest] = useState(false);
  const [term, setTerm] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const reasons = reviewReasonsFor(detail.details);
  const rejecting = stage === "REJECT";
  const correction: ReviewCorrection = {};
  if (slug && slug !== initialSlug) correction.categorySlug = slug;
  if (title.trim() !== detail.title.trim()) correction.title = title.trim();
  if (description.trim() !== original.trim()) correction.description = description.trim();
  const changed = Object.keys(correction).length > 0;
  const selected = categories.find(c => c.slug === slug);
  const issue = !slug ? (canEdit ? "Yayınlamak için kategori seçin." : "Kategoriyi bir yönetici seçmeli.")
    : canEdit && !selected ? "Bu kategori artık kullanılamıyor."
    : correction.title !== undefined && (correction.title.length < REVIEW_LIMITS.title[0] || correction.title.length > REVIEW_LIMITS.title[1]) ? "Başlık 3–160 karakter olmalı."
    : correction.description !== undefined && (correction.description.length < REVIEW_LIMITS.description[0] || correction.description.length > REVIEW_LIMITS.description[1]) ? "Açıklama 10–10.000 karakter olmalı." : "";
  const canSuggest = canEdit && !!correction.categorySlug && stage === "APPROVE";
  const phrase = canSuggest && suggest ? reviewLearningTerm(term, title, [content?.owner, content?.company]) : null;
  const invalidPhrase = canSuggest && suggest && !phrase;
  const noteRequired = rejecting || changed;
  const invalidNote = (noteRequired || note.trim().length > 0) && note.trim().length < REVIEW_LIMITS.reason[0];

  function go(next: Stage) {
    setStage(next); setError(""); setNote(""); setSuggest(false); setTerm("");
    scroll.current?.scrollTo(0,0);
    scroll.current?.focus();
  }
  async function submit() {
    if (!canDecide || stage === "inspect" || busy || invalidPhrase || invalidNote || (!rejecting && issue)) return;
    setBusy(true); onBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/moderation", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: caseId, reviewDecision: stage, expectedUpdatedAt: detail.updatedAt,
          resolutionNote: note.trim(), ...(phrase ? { learningPhrase: phrase } : {}), ...(!rejecting && changed ? { correction } : {}) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true || !result.outcome?.applied) {
        setError(result?.message || "Karar doğrulanamadı. Listeyi yenileyip kaydı kontrol edin.");
        return;
      }
      const matched = result.outcome.distribution?.matchedCompanyCount;
      const reach = matched > 0 ? " " + matched + " firma eşleşti." : " Henüz doğrulanmış bir firma eşleşmesi yok.";
      const status = result.outcome.learningStatus;
      const learning = status === "PENDING" ? " Ürün adı Maira için onay bekliyor."
        : status === "ACTIVE" ? " Maira bu eşleşmeyi zaten kullanıyor."
        : status === "REJECTED" ? " Bu eşleşme daha önce reddedilmiş. Önceki karar korundu." : "";
      onSaved(rejecting ? "Talep reddedildi. Gerekçe talep sahibine bildirildi." : "“" + title.trim() + "” yayınlandı." + reach + learning, !!learning);
    } catch {
      setError("Bağlantı kesildi. Tekrar denemeden önce listeyi yenileyin.");
    } finally { setBusy(false); onBusy(false); }
  }

  return <>
    <div tabIndex={-1} ref={scroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-sm outline-none [overflow-wrap:anywhere] sm:p-5">
      {stage === "inspect" ? <>
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <h3 className="flex items-center gap-2 font-semibold"><CircleAlert className="size-4" />Neden bekliyor?</h3>
          {!category.isActive && <p className="mt-1">Kayıtlı kategori kapalı. Aktif bir kategori seçin.</p>}
          {reasons.length ? reasons.map(reason => <p key={reason} className="mt-1">{reason}</p>) :
            <p className="mt-1">Talebin kapsamını ve kategorisini kontrol edin.</p>}
          {detail.details && <details className="mt-2 text-xs"><summary className="cursor-pointer font-medium">Sistem kaydını göster</summary><p className={body}>{detail.details}</p></details>}
        </section>
        {content ? <Original id={detail.id} content={content} /> : <section className={box}>
          <h3 className="font-semibold">{detail.title}</h3><p className="mt-1">{category.name}</p>
          <p className="mt-2">Tam metni ve düzenleme alanlarını yalnız yöneticiler görebilir.</p>
        </section>}
        {canEdit && <section className={box + " space-y-4"}>
          <div><h3 className="flex items-center gap-2 font-semibold"><PencilLine className="size-4 text-primary" />Yayınlanacak içerik</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Yazım hatalarını düzeltebilirsiniz. Alıcının ilk metni ve teknik tercihleri korunur.</p>
          </div>
          <label className="block font-medium">Kategori
            <select className={field} value={slug} onChange={e => setSlug(e.target.value)}>
              <option value="">Kategori seçin</option>
              {categories.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
          {needsCategory && <p className="-mt-2 text-xs text-muted-foreground">Kayıtlı kategori · {category.name}</p>}
          <label className="block font-medium">İlan başlığı
            <input className={field} value={title} maxLength={REVIEW_LIMITS.title[1]} onChange={e => setTitle(e.target.value)} />
          </label>
          <label className="block font-medium">İlan açıklaması
            <textarea className={field} rows={4} value={description} maxLength={REVIEW_LIMITS.description[1]} onChange={e => setDescription(e.target.value)} />
          </label>
          {changed && <button type="button" className="font-medium text-primary" onClick={() => { setSlug(initialSlug); setTitle(detail.title); setDescription(original); }}>Değişiklikleri geri al</button>}
        </section>}
      </> : <>
        <section className={box + " space-y-4"}>
          <h3 className="text-base font-semibold">{rejecting ? "Talebi reddet" : "Yayın önizlemesi"}</h3>
          {rejecting ? <><p className="font-medium">{detail.title}</p>
            <p>Talep yayınlanmayacak. {changed && "Bu ekrandaki değişiklikler kaydedilmeyecek."}</p></> : <>
            <Difference name="Kategori" before={category.name} after={selected?.name || category.name} />
            <Difference name="İlan başlığı" before={detail.title} after={title.trim()} />
            {content && <Difference name="İlan açıklaması" before={original} after={description.trim()} />}
            <p className="border-t border-border pt-3 text-muted-foreground">Onayladığınızda talep yayınlanır ve uygun tedarikçilere iletilir.</p>
          </>}
        </section>
        {canSuggest && <section className={box}>
          <label className="flex items-start gap-2 font-medium">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" disabled={busy}
              checked={suggest} onChange={event => setSuggest(event.target.checked)} />
            Maira’ya bu kategori için bir ürün adı öner
          </label>
          {suggest && <>
            <label className="mt-3 block font-medium">Ürün veya hizmet adı
              <input className={field} type="text" autoComplete="off" value={term} maxLength={48}
                disabled={busy} onChange={event => setTerm(event.target.value)}
                aria-describedby="learning-hint" aria-invalid={invalidPhrase && !!term} />
            </label>
            <p id="learning-hint" className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Başlıktan en fazla dört sözcük yazın. Kişi, firma, iletişim bilgisi veya sayı eklemeyin.
              Bu öneri, öğrenme listesinde ayrıca onaylandığında herkese açık olur.
            </p>
            {term && <p role="status" className={"mt-2 text-sm " + (phrase ? "text-primary" : "text-rose-700")}>
              {phrase ? "“" + phrase + "” → " + selected?.name : "Başlıktaki kısa ürün adını yalnızca harflerle yazın."}
            </p>}
          </>}
        </section>}
        <section className={box}>
          <label className="block font-semibold">{rejecting ? "Ret gerekçesi" : changed ? "Düzeltme gerekçesi" : "Karar notu (isteğe bağlı)"}
            <textarea required={noteRequired} rows={3} className={field} value={note} disabled={busy}
              maxLength={REVIEW_LIMITS.reason[1]} onChange={e => setNote(e.target.value)} />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">{rejecting ? "Bu gerekçeyi talep sahibi görecek." : "Bu not yönetim geçmişine kaydedilir."} {noteRequired ? "En az 5 karakter yazın." : "Not eklerseniz en az 5 karakter yazın."}</p>
        </section>
      </>}
    </div>
    <div className="shrink-0 space-y-2 border-t border-border bg-card p-4 sm:px-5">
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {stage === "inspect" && canDecide && issue && <p role="status" className="text-sm text-amber-900">{issue}</p>}
      {!canDecide ? <p className="text-sm">Bu hesapla yalnızca inceleme yapabilirsiniz.</p> :
        <div className="flex flex-wrap items-center justify-between gap-2">
          {stage === "inspect" ? <>
            <Button variant="ghost" className="text-rose-700" onClick={() => go("REJECT")}>Reddet</Button>
            <Button disabled={!!issue} onClick={() => go("APPROVE")}>Önizle <ArrowRight /></Button>
          </> : <>
            <Button variant="ghost" disabled={busy} onClick={() => go("inspect")}><ArrowLeft />Geri</Button>
            <Button variant={rejecting ? "destructive" : "default"} disabled={busy || invalidNote || invalidPhrase} onClick={submit}>
              {busy ? <Loader2 className="animate-spin" /> : <Check />}{rejecting ? "Reddet ve bildir" : changed ? "Düzelt ve yayınla" : "Onayla ve yayınla"}
            </Button>
          </>}
        </div>}
    </div>
  </>;
}
