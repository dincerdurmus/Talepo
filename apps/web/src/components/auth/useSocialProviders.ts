"use client";

import { useEffect, useState } from "react";

const initial = { google: false, facebook: false, twitter: false };

export function useSocialProviders() {
  const [social, setSocial] = useState<typeof initial | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/providers-status", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("providers-status");
        const data = (await response.json()) as Partial<typeof initial>;
        if (controller.signal.aborted) return;
        setSocial({
          google: data.google === true,
          facebook: data.facebook === true,
          twitter: data.twitter === true,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSocial(initial);
        // E-posta ile giriş, sağlayıcılar yüklenemese de kullanılabilir.
      });
    return () => controller.abort();
  }, []);

  const available = social ?? initial;
  return { ...available, loading: social === null, hasSocial: available.google || available.facebook || available.twitter };
}
