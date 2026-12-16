"use client";

import Link from "next/link";
import { Bell, CheckCircle2, ChevronDown, Handshake, Inbox, MessageCircle, Users } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import {
  SAYFAM_ACTIVITY_DEFAULT_OPEN,
  shouldShowSayfamActivityDisclosure,
  shouldShowSayfamUnreadBadge,
} from "@/lib/panel/sayfam-focus";
import type { SayfamActivityItem } from "@/lib/panel/sayfam-home-types";

import { CardHeading } from "./SayfamSummary";

const PREVIEW_COUNT = 4;

const activityIcons: Record<string, typeof Bell> = {
  NEW_OFFER: Inbox,
  NEW_MESSAGE: MessageCircle,
  OFFER_NEGOTIATE: Handshake,
  COUNTER_OFFER_RECEIVED: Handshake,
  COMPANY_INVITATION: Users,
  COMPANY_MEMBER_JOINED: Users,
  DEAL_COMPLETED: CheckCircle2,
  OFFER_ACCEPTED: CheckCircle2,
  COUNTER_OFFER_ACCEPTED: CheckCircle2,
  REQUEST_PUBLISHED: CheckCircle2,
};

function ActivityRow({ item }: { item: SayfamActivityItem }) {
  const Icon = activityIcons[item.type ?? ""] ?? Bell;
  return (
    <Link
      href={item.href}
      prefetch={false}
      className={item.unread ? "sf-unread" : undefined}
    >
      <span className="sf-newsIcon"><Icon size={19} aria-hidden /></span>
      <span className="sf-newsItem">
        <span>{item.title}{item.unread && <>
          <span className="sr-only">Okunmadı</span>
          <i className="talepo-beacon-unread-dot" aria-hidden />
        </>}</span>
        <span>{item.message}</span>
        <time>{item.timeLabel}</time>
      </span>
    </Link>
  );
}

export function PanelSayfamActivityFeed({
  items, unreadCount,
}: {
  items: SayfamActivityItem[];
  unreadCount: number;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(SAYFAM_ACTIVITY_DEFAULT_OPEN);
  const toggle = useRef<HTMLButtonElement>(null);
  const rest = items.slice(PREVIEW_COUNT);
  const canDisclose = shouldShowSayfamActivityDisclosure(rest.length);
  const showUnreadBadge = shouldShowSayfamUnreadBadge(unreadCount);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <aside className="sf-card">
      <CardHeading
        title="Son gelişmeler"
        href="/panel/bildirimler"
        label={showUnreadBadge ? `Tümü (${unreadCount})` : "Tümü"}
      />
      {!items.length && <p className="sf-empty">Yeni bir gelişme olduğunda burada göreceksiniz.</p>}
      <div className="sf-news">
        {items.slice(0, PREVIEW_COUNT).map((item) => <ActivityRow key={item.id} item={item} />)}
      </div>
      {canDisclose && (
        <>
          <button
            ref={toggle}
            type="button"
            className="sf-more"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            {open ? "Kapat" : `Diğer gelişmeleri aç (${rest.length})`}
            <ChevronDown size={16} aria-hidden />
          </button>
          <div id={panelId} className="sf-news talepo-beacon-activity-scroll" hidden={!open}>
            {rest.map((item) => <ActivityRow key={item.id} item={item} />)}
          </div>
        </>
      )}
    </aside>
  );
}
