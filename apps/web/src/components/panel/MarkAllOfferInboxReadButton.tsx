"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCheck, LoaderCircle } from "lucide-react";

import type { OfferInboxRole } from "@/lib/offer/offer-event-unread";
import { dispatchOfferInboxBadgeUpdate } from "@/lib/offer/offer-inbox-badge-events";

export function MarkAllOfferInboxReadButton({
  unreadCount,
  role,
}: {
  unreadCount: number;
  role: OfferInboxRole;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (unreadCount <= 0 && !pending) return null;

  const disabled = pending;

  async function onClick() {
    if (disabled) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/offers/inbox/read-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) {
        throw new Error(result.message || "Teklifler güncellenemedi.");
      }
      dispatchOfferInboxBadgeUpdate({ role, mode: "clear" });
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Teklifler güncellenirken bir hata oluştu.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="trade-mark-read">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={disabled}
        title="Tümünü okundu işaretle"
        aria-label="Tümünü okundu olarak işaretle"
        className="trade-secondary"
      >
        {pending ? (
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <CheckCheck className="h-4 w-4" aria-hidden />
        )}
        <span>Tümünü okundu olarak işaretle</span>
      </button>
      {error ? (
        <p className="mt-2 text-xs text-[#8b352b]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
