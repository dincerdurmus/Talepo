import "server-only";
import { createEngineClient, type BuyerInput } from "./client";
import type { Json } from "./contracts";
export type { BuyerInput } from "./client";
function config() {
  return { enabled: process.env.TALEPO_ANALYSIS_ENABLED === "true",
    endpoint: process.env.TALEPO_ANALYSIS_URL?.trim() ?? "",
    token: process.env.TALEPO_ANALYSIS_TOKEN?.trim() ?? "" };
}
export function engineStatus() {
  const c = config();
  return { configured: Boolean(c.endpoint && c.token.length >= 32), enabled: c.enabled,
    requestComposerWired: true, reviewPending: true };
}
export const checkEngineConnection = () => createEngineClient(config()).checkConnection();
export const extractWithEngine = (buyer: BuyerInput) => createEngineClient(config()).extract(buyer);
export const analyzeTopicsWithEngine = (buyer: BuyerInput) => createEngineClient(config()).analyze(buyer);
export const questionWithEngine = (buyer: BuyerInput, control: Json) => createEngineClient(config()).question(buyer, control);
export const interpretReplyWithEngine = (context: Json) => createEngineClient(config()).interpret(context);
export const imageCheckEnabled = () => process.env.TALEPO_IMAGE_CHECK_ENABLED === "true";
export const checkImageWithEngine = (dataUrl: string, context: Record<string, string | null | undefined>) =>
  createEngineClient({ ...config(), enabled: imageCheckEnabled() }).moderateImage(dataUrl, context);
