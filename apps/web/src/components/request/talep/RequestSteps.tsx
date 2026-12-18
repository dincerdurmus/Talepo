import { Check } from "lucide-react";
import css from "./ChatReview.module.css";

export function RequestSteps({ step, basics, details, preview }: {
  step: 2 | 3;
  basics: () => void;
  details?: () => void;
  preview?: () => void;
}) {
  return (
    <nav aria-label="Talep adımları" className={css.steps}>
      <button type="button" className={css.done} onClick={basics}>
        <i><Check size={14} aria-hidden /></i>Bilgiler
      </button>
      <span />
      <button type="button" aria-current={step === 2 ? "step" : undefined}
        className={step === 3 ? css.done : undefined} disabled={!details} onClick={details}>
        <i>{step === 2 ? 2 : <Check size={14} aria-hidden />}</i>Detaylar
      </button>
      <span />
      <button type="button" aria-current={step === 3 ? "step" : undefined} disabled={!preview} onClick={preview}>
        <i>3</i>Önizleme
      </button>
    </nav>
  );
}
