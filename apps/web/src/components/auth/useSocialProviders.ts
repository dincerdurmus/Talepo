"use client";

import { useEffect, useState } from "react";

const initial = { google: false, facebook: false, twitter: false };

export function useSocialProviders() {
  const [social, setSocial] = useState(initial);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/providers-status", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as Partial<typeof initial>;
        if (controller.signal.aborted) return;
        setSocial({
          google: data.google === true,
          facebook: data.facebook === true,
          twitter: data.twitter === true,
        });
      })
      .catch(() => {
        // E-posta ile giriş, sağlayıcılar yüklenemese de kullanılabilir.
      });
    return () => controller.abort();
  }, []);

  return { ...social, hasSocial: social.google || social.facebook || social.twitter };
}
