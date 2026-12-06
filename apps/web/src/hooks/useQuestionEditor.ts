"use client";
import { useEffect, useState } from "react";

import { readQuestionEdit, type ClientQuestionEdit } from "@/lib/request-composer/v2/question-edit-apply";

/** Editör bu süreyi geçerse kural motorunun soruları olduğu gibi kalır. */
const EDITOR_TIMEOUT_MS = 6_000;

/**
 * Cümle ve son kategori için soru editörünü bir kez çağırır. Aynı cümle ve
 * kategori tekrar istenmez; cümle değişince eski düzenleme bırakılır.
 * Editör kapalıysa, hata verirse ya da gecikirse null döner.
 */
export function useQuestionEditor(input: { text: string; categoryId: string | null; needType: string | null; ready: boolean }) {
  const [result, setResult] = useState<{ signature: string; edit: ClientQuestionEdit | null } | null>(null);
  const text = input.text.trim();
  const signature = `${input.categoryId ?? ""}|${input.needType ?? ""}|${text}`;

  useEffect(() => {
    if (!input.ready || !input.categoryId || text.length < 3) return;
    if (result?.signature === signature) return;
    const controller = new AbortController();
    let cancelled = false;
    const timeout = window.setTimeout(() => controller.abort(), EDITOR_TIMEOUT_MS);
    const debounce = window.setTimeout(() => {
      fetch("/api/question-editor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, categoryId: input.categoryId, needType: input.needType }),
        signal: controller.signal,
      })
        .then((response) => response.json())
        .then((data: { ok?: boolean; edit?: unknown }) => {
          if (cancelled) return;
          setResult({ signature, edit: data?.ok ? readQuestionEdit(data.edit) : null });
        })
        .catch(() => {
          /* ağ hatası ya da süre aşımı: kural soruları kalır; sayfa vazgeçtiyse yeniden denenir */
          if (cancelled) return;
          setResult({ signature, edit: null });
        })
        .finally(() => window.clearTimeout(timeout));
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [input.ready, input.categoryId, input.needType, text, signature, result?.signature]);

  /* Talep türü değişince yeni düzenleme gelene kadar aynı cümlenin önceki düzenlemesi kalır. */
  const sameRequest = result != null && result.signature.split("|")[0] === (input.categoryId ?? "") &&
    result.signature.slice(result.signature.indexOf("|", result.signature.indexOf("|") + 1) + 1) === text;
  return sameRequest ? result.edit : null;
}
