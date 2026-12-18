import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";

import auth from "./AuthSurface.module.css";
import styles from "./StatusSurface.module.css";

type StatusSurfaceProps = {
  title: string;
  badge?: ReactNode;
  children?: ReactNode;
  loginHref?: string;
};

/** Shared login layout for account links and 404s, without loading social providers. */
export function StatusSurface({ title, badge, children, loginHref }: StatusSurfaceProps) {
  const backLabel = loginHref ? "Girişe dön" : "Ana sayfa";
  return (
    <main className={auth.page}>
      <Link className={auth.back} href={loginHref ?? "/"} aria-label={backLabel}>
        <ArrowLeft aria-hidden="true" size={23} />
        <span>{backLabel}</span>
      </Link>
      <section className={`${auth.column} ${styles.status}`} aria-labelledby="status-title">
        <Link className={auth.brand} href="/" aria-label="Talepo ana sayfa">tale<span>po</span></Link>
        {badge && <div className={styles.badge}>{badge}</div>}
        <h1 id="status-title" aria-live="polite">{title}</h1>
        <div className={styles.content}>{children}</div>
      </section>
    </main>
  );
}

export function StatusAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={auth.submit}>
      {children}
      <ArrowRight size={21} aria-hidden="true" />
    </Link>
  );
}
