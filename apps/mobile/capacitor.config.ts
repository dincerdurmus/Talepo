import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Talepo telefon uygulaması (kurucu onayı, 2026-12-07).
 *
 * Uygulama sitenin kendisini açar: sayfalar talepo.online'dan gelir, sitede
 * yapılan her düzeltme uygulamaya kendiliğinden geçer. Uygulamaya özel
 * parçaları (cam alt menü) site, tarayıcı kimliğinin sonundaki "TalepoApp/"
 * işaretinden tanır (apps/web/src/lib/app-shell/app-mode.ts). İşaret
 * değişirse ikisi birlikte değişmeli.
 *
 * İnternet yoksa ya da site açılmazsa www/offline.html gösterilir.
 */
const config: CapacitorConfig = {
  appId: "online.talepo.app",
  appName: "Talepo",
  webDir: "www",
  appendUserAgent: "TalepoApp/0.1",
  backgroundColor: "#020807",
  server: {
    url: "https://talepo.online",
    cleartext: false,
    errorPath: "offline.html",
  },
  android: {
    allowMixedContent: false,
  },
  ios: {
    contentInset: "never",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: "#020807",
      showSpinner: false,
      androidScaleType: "CENTER_CROP",
    },
  },
};

export default config;
