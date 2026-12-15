import { REQUEST_MEDIA_MAX_BYTES } from "./request-media";

/** Keep one prepared image in this tab only, after the buyer opts in.
 * No filename or image data goes into the shared, long-lived text draft. */
const KEY = "talepo:login-photo:v1";
const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
type Session = Pick<Storage, "setItem" | "getItem" | "removeItem">;

export async function keepLoginPhoto(file: File, cover: boolean, session: Session, expiresAt: number) {
  if (!TYPES.has(file.type) || !file.size || file.size > REQUEST_MEDIA_MAX_BYTES) {
    throw new Error("Görsel hazırlanamadı.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const ticket = crypto.randomUUID();
  session.setItem(KEY, JSON.stringify({ ticket, expiresAt, cover, type: file.type, data: btoa(binary) }));
  return ticket;
}

/** Consume before decoding. Expired, unrelated or malformed entries never attach. */
export function takeLoginPhoto(session: Session, ticket: string | undefined, now = Date.now()) {
  const raw = session.getItem(KEY);
  if (!raw) return null;
  session.removeItem(KEY);
  if (!ticket || raw.length > Math.ceil(REQUEST_MEDIA_MAX_BYTES / 3) * 4 + 512) return null;
  try {
    const photo = JSON.parse(raw);
    if (photo?.ticket !== ticket || !Number.isFinite(photo.expiresAt) || photo.expiresAt <= now ||
        !TYPES.has(photo.type) || typeof photo.data !== "string") return null;
    const data = atob(photo.data);
    if (!data || data.length > REQUEST_MEDIA_MAX_BYTES) return null;
    const bytes = Uint8Array.from(data, (ch) => ch.charCodeAt(0));
    const extension = photo.type === "image/jpeg" ? "jpg" : photo.type.split("/")[1];
    return { file: new File([bytes], "ornek." + extension, { type: photo.type }), cover: photo.cover === true };
  } catch {
    return null;
  }
}

export function forgetLoginPhoto(session: Session) {
  session.removeItem(KEY);
}
