import Link from "next/link";
import type { ReactNode } from "react";

export function OfferInboxShell({
  tone, eyebrow, title, description, summary, cta, toolbar, actions, children, detailHeader,
}: {
  tone: "incoming" | "outgoing";
  eyebrow: string;
  title: string;
  description: string;
  summary: ReactNode;
  cta?: { href: string; label: string } | null;
  toolbar?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  detailHeader?: ReactNode;
}) {
  if (detailHeader) {
    return <div className={`trade-inbox trade-${tone}`}>{detailHeader}{children}</div>;
  }
  const status = <div className="trade-summary" role="status">{summary}</div>;
  return (
    <div className={`trade-inbox trade-${tone}`}>
      <header className="trade-heading">
        <span className="sr-only">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="sr-only">{description}</p>
        {tone === "outgoing" ? status : null}
        <div className="trade-actions">
          {actions}
          {cta ? <Link href={cta.href} className="trade-primary">{cta.label}</Link> : null}
        </div>
      </header>
      <div className="trade-filters">
        {toolbar}
        {tone === "incoming" ? status : null}
      </div>
      {children}
    </div>
  );
}
