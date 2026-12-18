import "server-only";

import { resolveEngineConfig } from "./engine/server";
import { readRequestRouteWith, type AiRouteVerdict } from "./ai-route-core";

export { AiRouteUnavailable, signRouteProduct, signRouteVerdict, signRouteVerdictHigh, verifyRouteVerdict, type AiRouteVerdict } from "./ai-route-core";

/** Sitedeki OpenAI bağlantısının (`TALEPO_LUNA_*`) açık ve yapılandırılmış olup olmadığı. */
export async function aiRouteStatus(): Promise<{ enabled: boolean }> {
  const config = await resolveEngineConfig();
  return { enabled: routeSwitchOn() && config.enabled && config.apiKey.length >= 10 };
}

/**
 * Kök okumanın kendi anahtarı: `TALEPO_AI_ROUTE_ENABLED=false` yalnız bu
 * okumayı kapatır, ürün sorusu asistanına dokunmaz. Kapalıyken site kurallı
 * motorla çalışır.
 */
function routeSwitchOn(): boolean {
  return process.env.TALEPO_AI_ROUTE_ENABLED?.trim().toLowerCase() !== "false";
}

/** Kök okuma, sunucunun kendi yapılandırmasıyla (bkz. ai-route-core.ts). */
export async function readRequestRoute(text: string): Promise<AiRouteVerdict> {
  const config = await resolveEngineConfig();
  return readRequestRouteWith({ ...config, enabled: config.enabled && routeSwitchOn() }, text);
}
