"use client";

import Link from "next/link";
import type { ReactNode } from "react";

type Props = { href: "/talep"; className: string; children: ReactNode };

/** Use the same draft and submit path for every generic CTA on the landing page. */
export function HomeRequestLink({ href, className, children }: Props) {
  return (
    <Link
      href={href}
      className={className}
      onNavigate={(event) => {
        const field = document.querySelector<HTMLTextAreaElement>("#home-request textarea[name=query]");
        if (!field?.value.trim() || !field.form) return;
        event.preventDefault();
        field.form.requestSubmit();
      }}
    >
      {children}
    </Link>
  );
}
