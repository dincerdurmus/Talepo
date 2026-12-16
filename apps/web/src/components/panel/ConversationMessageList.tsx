"use client";

import { Fragment, useCallback, useMemo, useState } from "react";

import { MessageImageLightbox } from "@/components/panel/MessageImageLightbox";
import {
  groupConversationMessages,
  type MessageRow,
} from "@/lib/message/attachment-group";

type ConversationMessageListProps = {
  now: number;
  messages: MessageRow[];
  viewerUserId: string;
  onOpenProfile?: (userId: string, displayName: string) => void;
};

const dayFormat = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  dateStyle: "long",
});
const timeFormat = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
});

export function ConversationMessageList({
  now,
  messages,
  viewerUserId,
  onOpenProfile,
}: ConversationMessageListProps) {
  const rows = useMemo(() => {
    // Grubun ilk kaydı, sistem satırları dâhil, aynı kimliği taşır.
    const dates = new Map(messages.map((row) => [row.id, row.createdAt]));
    return groupConversationMessages(messages, viewerUserId).map((item) => {
      const date = new Date(dates.get(item.id)!);
      return { item, day: dayFormat.format(date), time: timeFormat.format(date) };
    });
  }, [messages, viewerUserId]);
  const [lightbox, setLightbox] = useState<{
    images: { src: string; alt: string }[];
    startIndex: number;
  } | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);

  if (rows.length === 0) {
    return <p className="tm-thread-empty">Henüz mesaj yok.</p>;
  }

  const today = dayFormat.format(now);
  const yesterday = dayFormat.format(now - 86_400_000);

  return (
    <>
      <div className="tm-thread">
        {rows.map(({ item, day, time }, index) => {
          const divider = day !== rows[index - 1]?.day && (
            <p className="tm-thread-day">
              {day === today ? "Bugün" : day === yesterday ? "Dün" : day}
            </p>
          );

          if (item.kind === "system") {
            return (
              <Fragment key={item.id}>
                {divider}
                <p className="tm-thread-event">{item.content}</p>
              </Fragment>
            );
          }

          const senderLabel = item.senderName || "Katılımcı";
          const copy = item.kind === "image-group" ? item.caption : item.content;

          return (
            <Fragment key={item.id}>
              {divider}
              <div className="tm-bubble" data-mine={item.isMine} data-media={item.kind === "image-group"}>
                {item.kind === "image-group" && (
                  <div className="tm-bubble-images">
                    {item.images.map((image, imageIndex) => (
                      <button
                        key={image.id}
                        type="button"
                        onClick={() =>
                          setLightbox({
                            images: item.images.map((row) => ({
                              src: row.fileUrl,
                              alt: row.fileName,
                            })),
                            startIndex: imageIndex,
                          })
                        }
                        aria-label={`${image.fileName} fotoğrafını büyüt`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={image.fileUrl} alt={image.fileName} />
                      </button>
                    ))}
                  </div>
                )}
                {copy && <p className="tm-bubble-copy" dir="auto">{copy}</p>}
                <div className="tm-bubble-meta">
                  {!item.isMine && onOpenProfile && (
                    <button
                      type="button"
                      onClick={() => onOpenProfile(item.senderUserId, senderLabel)}
                      aria-label={`${senderLabel} profilini görüntüle`}
                    >
                      {senderLabel}
                    </button>
                  )}
                  <time dateTime={item.createdAt}>{time}</time>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>

      {lightbox && (
        <MessageImageLightbox
          images={lightbox.images}
          startIndex={lightbox.startIndex}
          open
          onClose={closeLightbox}
        />
      )}
    </>
  );
}
