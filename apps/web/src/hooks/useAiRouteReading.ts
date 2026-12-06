"use client";

import { useEffect, useReducer } from "react";

import { normalizeAiRouteText, type AiRouteReading } from "@/lib/request-composer/v2/ai-category-decision";
import { sanitizeRawInput } from "@/lib/request/raw-input";

/** Aynı cümle sayfa açık kaldıkça bir kez sorulur; cevapsızlık da saklanır. */
const readings = new Map<string, AiRouteReading | null>();
const pending = new Set<string>();

/**
 * KURAL MOTORU EMİN DEĞİLKEN CÜMLEYİ YAPAY ZEKÂYA DA SORAR (kurucu,
 * 2026-12-03). Kişi yazmayı bıraktıktan kısa süre sonra bir kez sorulur.
 * Cevap gelmezse ya da bağlantı kapalıysa `null` döner ve sayfa yalnız kural
 * motoruyla devam eder; okuma hiçbir zaman beklenen bir adım değildir.
 */
export function useAiRouteReading(rawText: string, enabled: boolean): AiRouteReading | null {
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  const text = sanitizeRawInput(rawText);
  const key = normalizeAiRouteText(text);
  const active = enabled && key.length >= 3 && key.length <= 600;

  useEffect(() => {
    if (!active || readings.has(key) || pending.has(key)) return;
    const timer = window.setTimeout(() => {
      pending.add(key);
      fetch("/api/request-route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
        .then(async (response) => {
          const value = (await response.json().catch(() => ({}))) as {
            ok?: boolean;
            verdict?: { categoryId?: string | null; confidence?: string; product?: string | null };
            signature?: string | null;
            productSignature?: string | null;
            highSignature?: string | null;
          };
          const confidence = value.verdict?.confidence;
          readings.set(
            key,
            response.ok && value.ok && value.verdict
              ? {
                  text,
                  categoryId: value.verdict.categoryId ?? null,
                  confidence: confidence === "high" || confidence === "medium" ? confidence : "low",
                  product: value.verdict.product ?? null,
                  signature: value.signature ?? null,
                  productSignature: value.productSignature ?? null,
                  highSignature: value.highSignature ?? null,
                }
              : null,
          );
        })
        .catch(() => readings.set(key, null))
        .finally(() => {
          pending.delete(key);
          refresh();
        });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [active, key, text]);

  return active ? readings.get(key) ?? null : null;
}
