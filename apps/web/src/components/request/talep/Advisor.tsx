"use client";

import { useId, useState } from "react";
import { ArrowRight, ChevronDown, Layers3, LockKeyhole, Sparkles } from "lucide-react";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import { MairaCharacter } from "./MairaCharacter";
import { advisorInvitation } from "@/lib/maira/advisor-invitation";
import type { AdvisorInput, HistorySummary } from "@/lib/maira/advisor";
import type { AdvisorState } from "./useChatExtras";
import css from "./Advisor.module.css";

type Props = { advisor: AdvisorState };
const tl = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + " TL";

export function AdvisorLaunch({advisor: a, input = a.input}: Props & { input?: AdvisorInput | null }) {
  const terms = useId();
  if (!a.visible) return null;
  if (a.current) return <button type="button" className={css.launch} data-testid="advisor-reopen" onClick={a.choose}>
    <Sparkles size={18} aria-hidden/><span>Maira’nın önerisine dön
      <small>{a.status} · Ek ücret yok</small></span><ArrowRight size={17} aria-hidden/>
  </button>;
  const message = advisorInvitation(input);
  return <section className={css.consent} data-testid="advisor-consent">
    <span className={css.orbit} aria-hidden />
    <div className={css.label}>
      <MairaCharacter mood="hazir" animated={false} shadow={false} className={css.face} />
      Maira danışmanlığı
    </div>
    <h3>{message.question}</h3>
    <p>{message.note} {message.comparison}</p>
    {a.failure && <p role="alert">{a.failure}</p>}
    {a.enough && <button type="button" key={a.consentLabel} data-testid="advisor-open"
      className={css.start} aria-describedby={terms} onClick={a.accept}>
      <Sparkles size={17} aria-hidden />{a.consentLabel}
    </button>}
    <p id={terms} className={css.terms}>
      {!a.enough ? a.status + ". Danışmanlık için " + MAIRA_COSTS.request + " kredi gerekiyor. Ücretsiz devam edebilirsiniz." :
        a.free ? a.status + ". Yayımlamasanız da bir hakkınız kullanılır." :
        "Başladığınızda " + MAIRA_COSTS.request + " kredi düşer. Talebi yayımlamasanız da iade edilmez."}
    </p>
  </section>;
}

function Comparables({ data, unavailable }: {data: HistorySummary | null; unavailable: boolean}) {
  if (!data) return <p data-testid="advisor-no-history" className={css.empty}>{unavailable ?
    "Geçmiş işlere şu anda ulaşamadım." :
    "Son 90 günde fiyat karşılaştırması için yeterli benzer iş bulamadım."}</p>;
  const lines = [
    ["Bütçe üst sınırı", data.budget], ["Anlaşılan firmanın ilk teklifi", data.first], ["Anlaşma bedeli", data.agreed],
  ] as const;
  return <details className={css.history} data-testid="advisor-history" onToggle={e=>{
    if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:"nearest"});
  }}>
    <summary><Layers3 size={19}/><span>{data.count} benzer iş · Son {data.days} gün
      <strong>{tl(data.agreed)} medyan anlaşma bedeli</strong></span><ChevronDown size={17}/></summary>
    <dl>{lines.map(([label,value])=>value !== null &&
      <div key={label}><dt>{label}</dt><dd>{tl(value)}</dd></div>)}</dl>
    {data.discount !== null && data.negotiated > 0 && <p>{data.negotiated} pazarlıkta ilk teklife göre medyan
      {data.discount > 0 ? " düşüş " : data.discount < 0 ? " artış " : " değişim "}
      <strong>%{Math.abs(data.discount).toLocaleString("tr-TR",{maximumFractionDigits:1})}</strong>.</p>}
    <p>Anlaşma tutarlarının ortadaki %50’si {tl(data.low)} ile {tl(data.high)} arasındaydı.</p>
    <small>Her iki tarafın da tamamlandığını onayladığı işlerin medyanlarıdır. Ödeme tutarı, pazarlık sonrası KDV ve nakliye koşulları ayrıca doğrulanmadı.</small>
  </details>;
}

export function AdvisorReportView({advisor: a}: Props) {
  const g = a.guide, current = a.current;
  if (!g || !current) return null;
  const { report } = current;
  return <section className={css.report} data-testid="advisor-report">
    <div className={css.topline}><Sparkles size={16}/> Maira’nın önerisi
      {!a.stale && <button type="button" onClick={a.askAgain}>{current.answer ? "Yanıtımı değiştir" : "Bir ayrıntı ekle"}</button>}</div>
    <small className={css.spent} role="status">{a.status}</small>
    <h3>{g.heading}</h3>
    <p>{g.reason}</p>
    <p>{g.check}</p>
    {g.alternative&&<div className={css.note}><strong>Alternatif fiyat isteği</strong><p>{g.alternative}</p></div>}
    {a.stale ? <p role="alert">Öneri önceki bilgilere ait. Yeniden danışmak isterseniz önce güncel ücreti göstereceğim.</p> :
      <Comparables data={report.history} unavailable={report.historyUnavailable}/>}
    <div className={css.spec}><strong>Firma için hazırladığım not</strong><p>{g.spec}</p></div>
    <small className={css.privacy}><LockKeyhole size={14}/> Yalnızca seçtiğiniz notlar talebe eklenir. Geçmiş fiyatlar size özeldir.</small>
  </section>;
}

export function AdvisorActions({advisor: a}: Props) {
  if(!a.guide || !a.current) return null;
  return <div className={css.buttons}>
    {a.stale ? <button type="button" onClick={a.reset}>Güncel bilgilerle başla</button> : <>
      {a.guide.alternative&&<button className={css.yes} type="button" onClick={()=>a.apply(true,true)}>Notu ekle ve alternatif fiyat iste</button>}
      <button type="button" onClick={()=>a.apply(true,false)}>Yalnızca notu ekle</button>
    </>}
    <button type="button" onClick={a.keep}>İlk tercihim kalsın</button>
  </div>;
}

/** The fallback form uses the same priced evaluation and keeps private
 * comparisons out of its draft, exactly as in the conversation. */
export function FormAdvisor({advisor: a}: Props) {
  const [text, setText] = useState("");
  if(!a.visible) return null;
  return <div className={css.classic}>
    {a.step === "preview" ? <AdvisorLaunch advisor={a}/> :
     a.step === "waiting" ? <p role="status">Maira talebinizi inceliyor…</p> :
     a.prompt ? <><strong>{a.prompt.question}</strong>
       <div className={css.buttons}>{a.prompt.choices.map(c=><button type="button" key={c} onClick={()=>a.reply(c)}>{c}</button>)}</div>
       <input placeholder="Kendi yanıtınızı yazın" maxLength={400} value={text} onChange={e=>setText(e.target.value)}/>
       <button type="button" disabled={!text.trim()} onClick={()=>a.reply(text)}>Yanıtla</button></> :
     <><AdvisorReportView advisor={a}/><AdvisorActions advisor={a}/></>}
    {a.step==="preview"&&a.answers.map(t=><p key={t.question}><strong>{t.question}</strong> · {t.answer}</p>)}
  </div>;
}
