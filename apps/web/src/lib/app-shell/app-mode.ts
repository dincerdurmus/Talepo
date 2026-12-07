/**
 * Uygulama modu (kurucu, 2026-12-07: mağaza uygulaması, "özenli kabuk").
 *
 * Telefon uygulaması siteyi kendi kabuğunun içinde açar ve tarayıcı kimliğinin
 * sonuna APP_USER_AGENT_TOKEN ekler (apps/mobile/capacitor.config.ts,
 * appendUserAgent). Site bunu görünce telefona özel parçaları açar: cam alt
 * menü, uygulamaya özel boşluklar. Tarayıcıdaki site hiç değişmez.
 *
 * Algılama istemcide, ilk boyamadan önce çalışan küçük bir betikle yapılır
 * (APP_MODE_BOOT_SCRIPT). Sunucuda başlık okumak kök düzeni dinamik yapardı;
 * bütün sayfaların önbelleği bozulmasın diye bu yol seçildi.
 */

export const APP_USER_AGENT_TOKEN = "TalepoApp";

/** html etiketine konan işaret; CSS ve bileşenler bunu okur. */
export const APP_MODE_ATTRIBUTE = "data-app";

export function isTalepoAppUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return new RegExp(`(^|\\s)${APP_USER_AGENT_TOKEN}/`).test(userAgent);
}

/** Tarayıcıda çalışan küçük kontrol; hata atarsa site normal açılır. */
export function isAppMode(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.hasAttribute(APP_MODE_ATTRIBUTE);
}

/**
 * Kök düzenin <head> içine gömülen betik. React yüklenmeden çalışır, böylece
 * alt menü ve gizlenen parçalar ilk karede doğru görünür (yanıp sönme olmaz).
 */
export const APP_MODE_BOOT_SCRIPT = `(function(){try{if(/(^|\\s)${APP_USER_AGENT_TOKEN}\\//.test(navigator.userAgent)){document.documentElement.setAttribute("${APP_MODE_ATTRIBUTE}","1")}}catch(e){}})();`;

/**
 * Alt menünün görünmediği yollar: talep yazma akışı kendi alt düğmesini taşır
 * (tasarım C3), panel kendi alt menüsünü hesap türüne göre kendisi çizer.
 */
export function isAppTabBarHiddenPath(pathname: string): boolean {
  if (pathname === "/talep" || pathname.startsWith("/talep/")) return true;
  if (pathname === "/panel" || pathname.startsWith("/panel/")) return true;
  if (pathname.startsWith("/admin")) return true;
  return false;
}
