/** Explicit browser allow-list. Never serialize a provider response/config verbatim. */
export type EngineStatus = {
  configured: boolean;
  enabled: boolean;
  requestComposerWired: boolean;
  reviewPending: boolean;
};
export function browserEngineStatus(value: EngineStatus) {
  return {
    ok: true as const,
    configured: value.configured,
    enabled: value.enabled,
    requestComposerWired: value.requestComposerWired,
    reviewPending: value.reviewPending,
  };
}
export function browserConnectionSuccess() {
  return { ok: true as const, available: true as const };
}
export function browserConnectionFailure(status: number) {
  return { ok: false as const, code: status === 401 ? "authentication_required" : status === 403 ? "forbidden" : "service_unavailable",
    message: "Hizmete şu anda ulaşılamıyor." };
}
