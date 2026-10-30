import { createEngineClient } from "@/server/request-understanding/engine/client";
import {
  isAllowedImageMime,
  parseImageDataUrl,
  readImageDimensions,
  type ParsedImageDataUrl,
} from "@/lib/media/image-validation";

export type ImageModerationContext = {
  requestTitle: string;
  categoryName?: string | null;
  city?: string | null;
  caption?: string | null;
  fileName?: string | null;
};

export type ImageModerationResult =
  | { ok: true; mimeType: ParsedImageDataUrl["mimeType"]; byteLength: number; dataUrl: string }
  | {
      ok: false;
      reason: "invalid" | "obscene" | "irrelevant";
      message: string;
    };

const EXPLICIT_NAME_PATTERN =
  /(nsfw|porn|xxx|nude|naked|sex|erotik|müstehcen|mustehcen|çıplak|ciplak|seks|porno)/i;

/**
 * Validate + moderate a message image before it is persisted.
 * Uses the private image-check service when enabled; otherwise
 * applies a solid structural gate + filename heuristics (pluggable AI path).
 */
export async function moderateMessageImage(
  dataUrl: string,
  context: ImageModerationContext,
): Promise<ImageModerationResult> {
  let parsed: ParsedImageDataUrl;

  try {
    parsed = parseImageDataUrl(dataUrl);
  } catch (error) {
    return {
      ok: false,
      reason: "invalid",
      message:
        error instanceof Error
          ? error.message
          : "Görsel doğrulanamadı. Farklı bir dosya deneyin.",
    };
  }

  if (!isAllowedImageMime(parsed.mimeType)) {
    return {
      ok: false,
      reason: "invalid",
      message: "Yalnızca JPEG, PNG veya WebP görselleri gönderilebilir.",
    };
  }

  const dimensions = readImageDimensions(parsed.buffer, parsed.mimeType);
  if (
    dimensions &&
    (dimensions.width < 32 ||
      dimensions.height < 32 ||
      dimensions.width > 8000 ||
      dimensions.height > 8000)
  ) {
    return {
      ok: false,
      reason: "invalid",
      message: "Görsel boyutu kabul edilen aralığın dışında.",
    };
  }

  const fileName = context.fileName?.trim() ?? "";
  if (fileName && EXPLICIT_NAME_PATTERN.test(fileName)) {
    return {
      ok: false,
      reason: "obscene",
      message:
        "Görsel uygun bulunmadı (müstehcen içerik şüphesi). Lütfen taleple ilgili bir fotoğraf gönderin.",
    };
  }

  const useImageService = process.env.TALEPO_IMAGE_CHECK_ENABLED === "true";
  if (useImageService) {
    const aiResult = await moderateWithService(dataUrl, context);
    if (!aiResult.ok) return aiResult;
  } else {
    const local = moderateLocallyWithoutAi(context);
    if (!local.ok) return local;
  }

  return {
    ok: true,
    mimeType: parsed.mimeType,
    byteLength: parsed.byteLength,
    dataUrl: dataUrl.trim(),
  };
}

async function moderateWithService(dataUrl: string, context: ImageModerationContext): Promise<Extract<ImageModerationResult, { ok: false }> | { ok: true }> {
  try {
    return await createEngineClient({ enabled: true, endpoint: process.env.TALEPO_ANALYSIS_URL ?? "", token: process.env.TALEPO_ANALYSIS_TOKEN ?? "" }).moderateImage(dataUrl, context);
  } catch {
    return { ok: false, reason: "invalid", message: "Görsel denetimine şu anda ulaşılamıyor. Biraz sonra tekrar deneyin." };
  }
}

/** Lightweight offline policy when the private image-check service is disabled. */
function moderateLocallyWithoutAi(
  context: ImageModerationContext,
): Extract<ImageModerationResult, { ok: false }> | { ok: true } {
  const caption = context.caption?.trim() ?? "";
  if (caption && EXPLICIT_NAME_PATTERN.test(caption)) {
    return {
      ok: false,
      reason: "obscene",
      message:
        "Görsel açıklaması uygun değil. Lütfen taleple ilgili bir fotoğraf gönderin.",
    };
  }

  // Optional offline relevance hint: if caption is present and shares no
  // meaningful tokens with the request title, reject as irrelevant.
  if (caption.length >= 8 && context.requestTitle.trim()) {
    const titleTokens = tokenize(context.requestTitle);
    const captionTokens = tokenize(caption);
    const overlap = titleTokens.filter((token) => captionTokens.includes(token));
    if (titleTokens.length >= 2 && overlap.length === 0) {
      return {
        ok: false,
        reason: "irrelevant",
        message: `Görsel açıklaması taleple (“${context.requestTitle}”) ilişkili görünmüyor. Lütfen ilgili bir fotoğraf veya açıklama kullanın.`,
      };
    }
  }

  return { ok: true };
}

function tokenize(value: string): string[] {
  const stop = new Set([
    "ve",
    "veya",
    "bir",
    "bu",
    "şu",
    "için",
    "ile",
    "olan",
    "gibi",
    "the",
    "and",
    "for",
  ]);

  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3 && !stop.has(part));
}
