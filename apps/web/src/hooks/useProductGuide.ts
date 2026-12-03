"use client";

import { useEffect, useReducer } from "react";

import {
  cleanProductGuide,
  PRODUCT_GUIDE_CATEGORIES,
  PRODUCT_GUIDE_PAGE_ENABLED,
  productGuideKey,
  setProductGuide,
} from "@/lib/request-composer/v2/product-guide";

/** Aynı ürün sayfa açık kaldıkça bir kez sorulur; cevapsızlık da saklanır. */
const asked = new Set<string>();
const pending = new Set<string>();

/**
 * ÜRÜN REHBERİNİ YÜKLER (kurucu, 2026-12-03). Ürün ve kategori belli olunca
 * bir kez sorar ve gelen rehberi soru motorunun okuduğu kayıt defterine
 * yazar; dönen sayı rehber geldikçe artar, sayfa soruları onunla yeniden
 * hesaplar. Rehber gelmezse soru motoru küratörlü listeyle devam eder.
 */
export function useProductGuide(categoryId: string | null | undefined, product: string | null | undefined, enabled: boolean): number {
  const [revision, refresh] = useReducer((value: number) => value + 1, 0);
  const category = (categoryId ?? "").trim();
  const name = (product ?? "").trim();
  const key = `${category}|${productGuideKey(name)}`;
  const active = PRODUCT_GUIDE_PAGE_ENABLED && enabled && PRODUCT_GUIDE_CATEGORIES.has(category) && productGuideKey(name).length >= 3 && name.length <= 60;

  useEffect(() => {
    if (!active || asked.has(key) || pending.has(key)) return;
    const timer = window.setTimeout(() => {
      pending.add(key);
      fetch("/api/product-guide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId: category, product: name }),
      })
        .then(async (response) => {
          const value = (await response.json().catch(() => ({}))) as { ok?: boolean; guide?: unknown };
          const guide = response.ok && value.ok ? cleanProductGuide(value.guide) : null;
          if (guide) setProductGuide(category, name, guide);
        })
        .catch(() => undefined)
        .finally(() => {
          asked.add(key);
          pending.delete(key);
          refresh();
        });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [active, key, category, name]);

  return revision;
}
