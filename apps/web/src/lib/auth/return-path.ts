export const PANEL_PATH_HEADER = "x-talepo-panel-path";

// Never copy free text, payment tokens or action flags to an authentication URL.
const filterKeys = ["tab", "category", "focus", "taxonomyNode", "taxonomyLeaf", "leafExact", "urgent", "since", "from"];
const offerKeys = ["liste", "durum", "gorunum", "sayfa", "teklif", "tur"];

function returnKeys(path: string) {
  switch (path) {
    case "/panel/profil": return ["sekme"];
    case "/panel/taleplerim": return ["durum"];
    case "/panel/talepler": return filterKeys;
    case "/panel/firsatlar": return [...filterKeys, "view", "opsFilter"];
    case "/panel/asistan": return ["tab", "request"];
    case "/panel/teklifler":
    case "/panel/gelen-teklifler": return offerKeys;
    default: return path.startsWith("/panel/gelen-teklifler/") ? offerKeys : [];
  }
}

/** Only pass navigation state to sign-in. Panel permissions are still checked at the destination. */
export function panelReturnPath(value: string | null) {
  if (!value || !/^\/panel(?:\/|\?|$)/.test(value) || /[\\#]/.test(value)) return "/panel";
  const { pathname, searchParams } = new URL(value, "https://talepo.invalid");
  if (!/^\/panel(?:\/[a-zA-Z0-9_-]{1,100}){0,3}\/?$/.test(pathname)) return "/panel";
  const path = pathname.replace(/\/$/, "");
  if (path === "/panel/plan/odeme") return "/panel/plan";
  const query = new URLSearchParams();
  for (const key of returnKeys(path)) {
    const item = searchParams.get(key);
    if (item && /^[a-zA-Z0-9_-]{1,100}$/.test(item)) query.set(key, item);
  }
  return query.size ? `${path}?${query}` : path;
}

/** Credentials can return an absolute same-origin URL. Query links use relative paths only. */
export function authReturnPath(value: string | null, origin?: string): string {
  if (!value || (!origin && !value.startsWith("/")) || value.startsWith("//") || value.includes("\\")) {
    return "/panel";
  }
  try {
    const base = origin ?? "https://talepo.invalid";
    const url = new URL(value, base);
    if (url.origin !== base || url.username || url.password) return "/panel";
    if (url.pathname === "/talep") return "/talep";
    if (/^\/admin(?:\/[a-zA-Z0-9_-]{1,100}){0,4}$/.test(url.pathname)) return url.pathname;
    const path = url.pathname.replace(/^\/(talepler|taleplerim|profil|mesajlar)$/, "/panel/$1");
    return panelReturnPath(path + url.search);
  } catch {
    return "/panel";
  }
}

export function authPageHref(page: "/giris" | "/sifremi-unuttum" | "/kayit", value: string | null) {
  const path = authReturnPath(value);
  return path === "/panel" ? page : `${page}?callbackUrl=${encodeURIComponent(path)}`;
}
