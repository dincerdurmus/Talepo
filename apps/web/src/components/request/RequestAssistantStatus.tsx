"use client";
import { useMairaBalance } from "@/components/panel/useMairaBalance";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import type { AssistantView } from "@/lib/request-assistant-contract";
import { fieldDisplayLabel } from "@/lib/request-composer/ui-helpers";

function attributeLabel(key: string): string {
  const label = fieldDisplayLabel(key) ?? key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  return label.charAt(0).toLocaleUpperCase("tr-TR") + label.slice(1);
}

function display(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(display).filter(Boolean).join(" · ");
  if (typeof value === "object") return Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([key, v]) => `${attributeLabel(key)}: ${display(v)}`).join(" · ");
  return String(value);
}
// A failed start may need a new reservation on retry. Never upgrade a
// displayed free trial to a paid evaluation if another tab uses it first.
function EvaluationConsent({ disabled, submit, retry }: {
  disabled: boolean; submit: (trialOnly: boolean) => void; retry: boolean;
}) {
  const { balance, failed, refresh } = useMairaBalance();
  const cost = MAIRA_COSTS.request;
  if (failed) return <p className="mt-2 text-sm">Bakiye yüklenemedi. <button type="button" className="underline" onClick={refresh}>Yenile</button></p>;
  if (!balance) return <p role="status" className="mt-2 text-sm">Bakiye kontrol ediliyor…</p>;
  const trial = balance.trials.request > 0;
  if (!trial && balance.remaining < cost) return <p className="mt-2 text-sm">
    Değerlendirme için {cost} kredi gerekiyor. Bakiyen {balance.remaining} kredi. Formu ücretsiz tamamlayabilirsin.
  </p>;
  return <>
    <p className="mt-2 text-sm text-teal-950">{trial ? "Yayımlamasan da bir deneme hakkın kullanılır." :
      `Başlattığında ${cost} kredi düşer. Talebini yayımlamasan da iade edilmez.`}</p>
    <button type="button" disabled={disabled} onClick={() => submit(trial)}
    className="mt-3 rounded-xl bg-teal-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">
    {retry ? "Tekrar dene" : "Talebimi değerlendir"} · {trial ? "Ücretsiz dene" : `${cost} kredi kullan`}
    </button>
  </>;
}

export function RequestAssistantStatus(props: { current: AssistantView | null; busy: boolean; error: string; canStart: boolean; questionsManagedByApp: boolean; onStart: (trialOnly: boolean) => void; onRetry: (trialOnly: boolean) => void; onShowQuestion: () => void }) {
  const c = props.current;
  const replies = c?.replies ?? c?.turns ?? [];
  const hasError = Boolean(props.error || c?.status === "error");
  const mayCharge = !c || (c.status === "error" && !replies.length && !c.turns.length);
  return <section data-testid="request-assistant" aria-busy={props.busy} className="mt-4 rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
    <h2 className="font-semibold text-teal-950">Maira ile talebini netleştir</h2>
    <p className="mt-1 text-xs text-teal-900/75">{props.questionsManagedByApp ? "Bu ürün için kategorisine uygun hazır sorularla devam edebilirsin." : "Neye dikkat edeceğinden emin değilsen Maira eksik ayrıntıları sorabilir. Soruları yanıtlamak ve formu kendin doldurmak ücretsiz."}</p>
    {!props.questionsManagedByApp && mayCharge && !props.busy &&
      <EvaluationConsent disabled={!props.canStart} retry={hasError} submit={hasError ? props.onRetry : props.onStart} />}
    <div role="status" aria-live="polite" className="mt-2 text-sm text-teal-950">
      {props.busy ? "Talebin değerlendiriliyor. Yanıtlar otomatik kaydedilir." : !hasError && c?.message}
    </div>
    {c?.question && !props.busy && !props.questionsManagedByApp && <button type="button" onClick={props.onShowQuestion} className="mt-2 text-sm font-semibold text-teal-900 underline">Soruya geç</button>}
    {hasError && <div role="alert" className="mt-3 text-sm text-red-800"><p>{props.error || c?.message}</p>
      {!mayCharge && <button type="button" disabled={props.busy} onClick={() => props.onRetry(true)} className="mt-2 rounded-lg border border-red-300 px-3 py-2">Tekrar dene</button>}
    </div>}
    {c?.extraction && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-teal-950">Talep ve cevaplarından çıkarılan bilgiler</summary>
      <p className="mt-2 text-xs text-teal-900/75">İlk talebin ve sonradan verdiğin cevaplar birlikte değerlendirilir.</p>
      <dl className="mt-3 space-y-3">
      <div data-testid="assistant-product"><dt className="text-xs text-teal-900/70">Ürün</dt><dd>{c.product || "Netleştirilmeli"}</dd></div>
      {!!Object.keys(c.attributes).length && <div className="border-t border-teal-200/70 pt-3" data-testid="assistant-attributes">
        <dt className="mb-2 text-xs font-semibold text-teal-900/70">Ürün özellikleri</dt>
        <dd><dl className="space-y-2">{Object.entries(c.attributes).map(([key, value]) => <div key={key}>
          <dt className="text-xs text-teal-900/70">{attributeLabel(key)}</dt><dd>{display(value)}</dd>
        </div>)}</dl></dd>
      </div>}
      {([ ["Satın alma miktarı", "purchase_quantity"], ["Bütçe", "budget_amount"], ["Konum", "location"] ] as const).map(([label, key]) => {
        const v = c.extraction?.[key] as Record<string, unknown> | undefined;
        return v?.status === "stated" ? <div key={key}><dt className="text-xs text-teal-900/70">{label}</dt><dd>{display(v.source_text)}</dd></div> : null;
      })}
    </dl></details>}
    {!!replies.length && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium text-teal-950">Kaydedilen cevapların ({replies.length})</summary><ol className="mt-2 space-y-3">{replies.map((t, i) => <li key={i}><p className="font-medium">{t.question}</p><p>{t.skipped ? "Bu konu geçildi." : t.answer}</p></li>)}</ol></details>}
  </section>;
}
