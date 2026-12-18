/** Next can see an internal origin behind a reverse proxy. Use the configured
 * site address, never a client-supplied Host or X-Forwarded-Host override. */
export function hasAppOrigin(request: Request): boolean {
  const site = process.env.APP_BASE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || request.url;
  try {
    const url = new URL(site);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      request.headers.get("origin") === url.origin;
  } catch {
    return false;
  }
}
