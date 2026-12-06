"use client";
import { useEffect, useRef, useState } from "react";

import { readQuestionEdit, type ClientQuestionEdit } from "@/lib/request-composer/v2/question-edit-apply";

/**
 * Editör bu süreyi geçerse kural motorunun soruları olduğu gibi kalır.
 * Düzenleme yalnız isteğe bağlı sorulara dokunur ve kişi o sırada bütçe ile
 * konumu cevaplıyordur; beklemek akışı tutmaz. Canlıda ilk (soğuk) çağrı
 * 6 saniyeyi geçip kesildi (2026-12-06); sonraki çağrılar 2 ile 5 saniye.
 */
const EDITOR_TIMEOUT_MS = 12_000;

type EditorResult = { signature: string; requestKey: string; edit: ClientQuestionEdit | null };

/**
 * Cümle, son kategori ve talep türü için soru editörünü BİR KEZ çağırır.
 *
 * Ölçüldü (canlı, 2026-12-06): ilk sürüm sayfa her yeniden çizildiğinde
 * isteği iptal edip yeniden başlatıyordu; tek talepte 129 istek gitti. Artık
 * her imza için tek istek uçar, sayfa yeniden çizilse de iptal edilmez;
 * yalnız süre aşımı keser. Editör kapalıysa, hata verirse ya da gecikirse
 * null döner.
 */
export function useQuestionEditor(input: { text: string; categoryId: string | null; needType: string | null; ready: boolean }) {
  const [results, setResults] = useState<EditorResult[]>([]);
  const requested = useRef(new Set<string>());
  const text = input.text.trim();
  const requestKey = `${input.categoryId ?? ""}|${text}`;
  const signature = `${requestKey}|${input.needType ?? ""}`;

  useEffect(() => {
    if (!input.ready || !input.categoryId || text.length < 3) return;
    if (requested.current.has(signature)) return;
    requested.current.add(signature);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), EDITOR_TIMEOUT_MS);
    const settle = (edit: ClientQuestionEdit | null) => {
      window.clearTimeout(timeout);
      setResults((prior) => [...prior.filter((r) => r.signature !== signature).slice(-19), { signature, requestKey, edit }]);
    };
    fetch("/api/question-editor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, categoryId: input.categoryId, needType: input.needType }),
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then((data: { ok?: boolean; edit?: unknown }) => settle(data?.ok ? readQuestionEdit(data.edit) : null))
      /* ağ hatası ya da süre aşımı: kural soruları kalır */
      .catch(() => settle(null));
  }, [input.ready, input.categoryId, input.needType, text, signature, requestKey]);

  const exact = results.find((r) => r.signature === signature);
  if (exact) return exact.edit;
  /* Talep türü değişince yeni düzenleme gelene kadar aynı cümlenin son düzenlemesi kalır. */
  const sameRequest = results.filter((r) => r.requestKey === requestKey).at(-1);
  return sameRequest ? sameRequest.edit : null;
}
