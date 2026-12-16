"use client";

import { notificationTopics, notificationsHref, parseNotificationTopic, type NotificationTopic } from "@/lib/notifications/topics";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckCheck, ChevronDown, LoaderCircle } from "lucide-react";

export function MarkAllNotificationsReadButton({
  unreadCount,
  topic,
}: {
  topic?: NotificationTopic | null;
  unreadCount: number;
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
      const target = "/api/notifications/read-all";
      const response = await fetch(topic ? `${target}?konu=${topic}` : target, {
        method: "POST",
      });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) {
        throw new Error(result.message || "Bildirimler güncellenemedi.");
      }
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Bildirimler güncellenirken bir hata oluştu.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="tn-read-wrap">
      <button
        type="button"
        onClick={() => void onClick()}
        disabled={disabled}
        aria-label={`${topic ? notificationTopics[topic] + " konusundaki bildirimleri" : "Tüm bildirimleri"} okundu olarak işaretle (${unreadCount})`}
        className="tn-read"
        aria-busy={pending}
      >
        {pending ? (
          <LoaderCircle size={18} className="animate-spin" aria-hidden />
        ) : (
          <CheckCheck size={18} strokeWidth={1.65} aria-hidden />
        )}
        <span>{topic ? "Bu konuyu okundu olarak işaretle" : "Tümünü okundu olarak işaretle"}</span>
      </button>
      {error && <p className="tn-error" role="alert">{error}</p>}
    </div>
  );
}

export function NotificationTopicSelect({
  topic,
  unreadOnly,
}: {
  topic: NotificationTopic | null;
  unreadOnly: boolean;
}) {
  const router = useRouter();
  return (
    <label className="tn-topic">
      <span aria-hidden>{topic ? notificationTopics[topic] : "Tüm konular"}</span>
      <ChevronDown size={15} strokeWidth={1.65} aria-hidden />
      <select
        aria-label="Bildirim konusu"
        value={topic ?? ""}
        onChange={(event) => router.push(notificationsHref(parseNotificationTopic(event.target.value), unreadOnly))}
      >
        <option value="">Tüm konular</option>
        {Object.entries(notificationTopics).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
    </label>
  );
}
