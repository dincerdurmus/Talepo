import "server-only";

import { resolveEngineConfig } from "./engine/server";
import { readRequestRouteWith, type AiRouteVerdict } from "./ai-route-core";

export { AiRouteUnavailable, signRouteVerdict, verifyRouteVerdict, type AiRouteVerdict } from "./ai-route-core";

/** Sitedeki OpenAI bağlantısının (`TALEPO_LUNA_*`) açık ve yapılandırılmış olup olmadığı. */
export function aiRouteStatus(): { enabled: boolean } {
  const config = resolveEngineConfig();
  return { enabled: config.enabled && config.apiKey.length >= 10 };
}

/** Kök okuma, sunucunun kendi yapılandırmasıyla (bkz. ai-route-core.ts). */
export function readRequestRoute(text: string): Promise<AiRouteVerdict> {
  return readRequestRouteWith(resolveEngineConfig(), text);
}
