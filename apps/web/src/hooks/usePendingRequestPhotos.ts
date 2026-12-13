"use client";

/**
 * TALEP YAZILIRKEN SEÇİLEN GÖRSELLER (kurucu, 2026-12-13).
 *
 * Talep yayınlanana kadar veritabanında satırı yoktur; seçilen görseller bu
 * kancada, tarayıcının belleğinde bekler. Talep yayınlanınca `uploadTo`
 * onları sırayla yükler ve seçilmiş talep fotosunu işaretler. Görsel yayın
 * kapısı değildir: yükleme yayını beklemez, hatası talebi geri almaz.
 *
 * Bilinen sınır: giriş yapmamış kişi yayına bastığında giriş sayfasına gider
 * ve bellekteki görseller kaybolur; talep metni saklanır, görseller
 * saklanmaz. Kişi görselleri yayından sonra talebinin sayfasından ekler.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { RequestMediaPickerItem } from "@/components/request/RequestMediaPicker";
import { REQUEST_MEDIA_MAX_COUNT } from "@/lib/request/request-media";
import {
  uploadPendingRequestPhotos,
  type PendingRequestPhoto,
  type RequestMediaUploadResult,
} from "@/lib/request/request-media-client";

export type PendingRequestPhotoUpload =
  | { status: "idle" }
  | { status: "uploading"; done: number; total: number }
  | { status: "done"; total: number; result: RequestMediaUploadResult };

export function usePendingRequestPhotos() {
  const [photos, setPhotos] = useState<PendingRequestPhoto[]>([]);
  const [coverId, setCoverId] = useState<string | null>(null);
  const [upload, setUpload] = useState<PendingRequestPhotoUpload>({ status: "idle" });
  const photosRef = useRef<PendingRequestPhoto[]>([]);
  const coverRef = useRef<string | null>(null);

  useEffect(() => {
    photosRef.current = photos;
    coverRef.current = coverId;
  }, [photos, coverId]);

  /* Sayfa kapanırken önizleme adresleri serbest bırakılır. */
  useEffect(
    () => () => {
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.previewUrl);
    },
    [],
  );

  const add = useCallback((files: File[]) => {
    setPhotos((current) => {
      const room = Math.max(0, REQUEST_MEDIA_MAX_COUNT - current.length);
      const added = files.slice(0, room).map((file) => ({
        localId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name,
      }));
      return [...current, ...added];
    });
  }, []);

  const remove = useCallback((localId: string) => {
    setPhotos((current) => {
      const target = current.find((photo) => photo.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((photo) => photo.localId !== localId);
    });
    setCoverId((current) => (current === localId ? null : current));
  }, []);

  const reset = useCallback(() => {
    for (const photo of photosRef.current) URL.revokeObjectURL(photo.previewUrl);
    setPhotos([]);
    setCoverId(null);
    setUpload({ status: "idle" });
  }, []);

  /** Yayından sonra çağrılır; görsel yoksa hiçbir şey yapmaz. */
  const uploadTo = useCallback(async (requestId: string) => {
    const pending = photosRef.current;
    if (pending.length === 0) return;
    setUpload({ status: "uploading", done: 0, total: pending.length });
    const result = await uploadPendingRequestPhotos(requestId, pending, coverRef.current, (done, total) =>
      setUpload({ status: "uploading", done, total }),
    );
    setUpload({ status: "done", total: pending.length, result });
  }, []);

  const items = useMemo<RequestMediaPickerItem[]>(
    () => photos.map((photo) => ({ id: photo.localId, src: photo.previewUrl, name: photo.name })),
    [photos],
  );

  return { items, coverId, setCover: setCoverId, add, remove, reset, uploadTo, upload, count: photos.length };
}
