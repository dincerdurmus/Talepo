"use client";

import { useCallback, useEffect, useState } from "react";

type Balance = {
  simulation: boolean;
  professional: boolean;
  remaining: number;
  monthly: number;
  extra: number;
  trials: Record<string, number>;
};

export function useMairaBalance() {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active: AbortController | undefined;
    async function refresh() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      try {
        const response = await fetch("/api/maira/credits", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("credits_unavailable");
        const data: Balance = await response.json();
        if (controller.signal.aborted) return;
        setBalance(data);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      active?.abort();
    };
  }, [retry]);

  const refresh = useCallback(() => setRetry(value => value + 1), []);
  return { balance: failed ? null : balance, failed, refresh };
}
