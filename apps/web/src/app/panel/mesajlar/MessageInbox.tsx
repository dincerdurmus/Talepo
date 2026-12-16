"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef } from "react";

export type InboxRow = {
  id: string;
  person: string;
  subject: string;
  preview: string;
  status: string;
  unread: boolean;
  iso: string;
  time: string;
  shortDate: string;
  group: string;
};

type Props = {
  rows: InboxRow[];
  company?: string;
  summary: string;
  unreadCount: number;
};

export function MessageInbox({ rows, company, summary, unreadCount }: Props) {
  const { id } = useParams<{ id?: string }>();
  const selected = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const row = selected.current;
    if (!row || !row.offsetHeight) return;
    // Bağlantıyla açılan eski yazışma da listenin görünür bölümünde kalsın.
    row.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [id]);

  return (
    <>
      <section aria-label="Yazışmalar" className="tm-inbox" data-selected={Boolean(id)}>
        <div className="tm-inbox-head">
          <h1>Mesajlar</h1>
          <span aria-label={summary} role="status">
            {unreadCount ? `${unreadCount} okunmamış` : rows.length ? "Tümü okundu" : ""}
          </span>
        </div>
        <div className="tm-rows">
          {rows.map((row, i) => {
            const active = row.id === id;
            return (
              <div key={row.id}>
                {rows[i - 1]?.group !== row.group && (
                  <h2 className="tm-day">{row.group}</h2>
                )}
                <Link
                  prefetch={false}
                  scroll={false}
                  href={`/panel/mesajlar/${row.id}`}
                  className="tm-row"
                  aria-current={active ? "page" : undefined}
                  ref={active ? selected : undefined}
                >
                  <span className="tm-avatar" aria-hidden>{row.person.charAt(0).toLocaleUpperCase("tr-TR")}</span>
                  <span className="tm-row-copy">
                    <span className="tm-row-heading">
                      {row.unread && <span className="tm-unread"><span className="sr-only">Okunmadı</span></span>}
                      <span className="tm-ellipsis">{row.person}</span>
                      <time dateTime={row.iso || undefined}>
                        <span className="tm-long-date">{row.time}</span>
                        <span className="tm-short-date">{row.shortDate}</span>
                      </time>
                    </span>
                    <span className="tm-ellipsis tm-subject">{row.subject}</span>
                    <span className="tm-ellipsis tm-preview">
                      {row.status && <span>{row.status} · </span>}
                      {row.preview}
                    </span>
                  </span>
                </Link>
              </div>
            );
          })}
        </div>
      </section>
      {!id && (
        <section className={rows.length ? "tm-placeholder" : "tm-empty"}>
          {rows.length ? (
            <>
              <h2>Bir yazışma seçin</h2>
              <p>Mesajlarınızı ve teklifin geçmişini burada görebilirsiniz.</p>
            </>
          ) : (
            <>
              <h2>Henüz bir yazışma yok.</h2>
              <p>{company
                ? "Firmanızın teklifleriyle ilgili sorular ve kabul edilen tekliflerin yazışmaları burada görünür."
                : "Tekliflerle ilgili sorularınız ve anlaşma sonrası yazışmalarınız burada görünür."}</p>
              <div>
                <Link href={company ? "/panel/talepler" : "/panel/gelen-teklifler"}>{company ? "Talepleri keşfet" : "Gelen teklifler"}</Link>
                <Link href={company ? "/panel/teklifler" : "/panel/taleplerim"}>{company ? "Tekliflerimiz" : "Taleplerim"}</Link>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
