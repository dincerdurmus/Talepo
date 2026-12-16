import {
  formatConversationProcessTime,
  type ConversationProcessStep,
} from "@/lib/message/conversation-process";

export function ConversationProcessRail({ steps }: { steps: ConversationProcessStep[] }) {
  if (!steps.length) return null;
  return (
    <section className="tm-process" aria-label="Süreç">
      <h2>Süreç</h2>
      <ol>
        {steps.map((step) => {
          const label = step.id === "request" ? "Talep oluşturuldu" : step.label;
          const line = (
            <span className="tm-event">
              <span>{label}</span>
              {step.at && <time dateTime={step.at}>{formatConversationProcessTime(step.at)}</time>}
            </span>
          );
          return (
            <li key={step.id}>
              {step.detail ? (
                <details>
                  <summary>{line}</summary>
                  <p>{step.detail}</p>
                </details>
              ) : line}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
