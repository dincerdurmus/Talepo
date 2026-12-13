"use client";

/**
 * YAYINLANMIŞ TALEPTE GÖRSEL YÖNETİMİ (kurucu, 2026-12-13).
 *
 * Talebin sahibi kendi talebinin sayfasında örnek görsel ekler, siler ve
 * talep fotosunu seçer. Her işlem hemen sunucuya gider; sunucu reddederse
 * (denetim, sınır, kapanmış talep) mesajı seçicide görünür ve liste
 * değişmez. Talep kapandıysa görseller yalnız gösterilir.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";

import { RequestMediaGallery } from "@/components/request/RequestMediaGallery";
import { RequestMediaPicker, type RequestMediaPickerItem } from "@/components/request/RequestMediaPicker";
import { requestMediaSrc } from "@/lib/request/request-media";
import {
  deleteRequestPhoto,
  setRequestPhotoCover,
  uploadRequestPhoto,
} from "@/lib/request/request-media-client";

type Props = {
  requestId: string;
  initial: Array<{ id: string; isCover: boolean }>;
  /** Talep hâlâ değiştirilebilir durumda mı (sunucu yine kendi kontrolünü yapar). */
  editable: boolean;
};

export function RequestMediaManager({ requestId, initial, editable }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<RequestMediaPickerItem[]>(() =>
    initial.map((item, index) => ({ id: item.id, src: requestMediaSrc(requestId, item.id), name: `Görsel ${index + 1}` })),
  );
  const [coverId, setCoverId] = useState<string | null>(() => initial.find((item) => item.isCover)?.id ?? null);

  if (!editable) {
    return <RequestMediaGallery requestId={requestId} items={initial} />;
  }

  return (
    <div
      data-testid="request-media-manager"
      className="rounded-[28px] border border-black/[0.06] bg-white p-6 shadow-[0_18px_60px_rgba(0,0,0,0.04)]"
    >
      <RequestMediaPicker
        items={items}
        coverId={coverId}
        onAdd={async (files) => {
          /* Sırayla yüklenir; biri reddedilirse öncekiler listede kalır ve hata gösterilir. */
          for (const file of files) {
            const media = await uploadRequestPhoto(requestId, file);
            setItems((current) => [...current, { id: media.id, src: media.src, name: file.name }]);
          }
        }}
        onRemove={async (id) => {
          await deleteRequestPhoto(requestId, id);
          setItems((current) => current.filter((item) => item.id !== id));
          if (id === coverId) {
            setCoverId(null);
            router.refresh();
          }
        }}
        onCoverChange={async (id) => {
          const target = id ?? coverId;
          if (!target) return;
          await setRequestPhotoCover(requestId, target, id !== null);
          setCoverId(id);
          /* Sayfanın üstündeki kapak sunucudan gelir; yeniden okunur. */
          router.refresh();
        }}
      />
    </div>
  );
}
