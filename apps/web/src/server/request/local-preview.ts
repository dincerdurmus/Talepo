/** Explicit local draft mode; never available in a production build. */
export function isLocalRequestPreview() {
  return process.env.NODE_ENV === "development" && process.env.TALEPO_LOCAL_REQUEST_PREVIEW === "true";
}
