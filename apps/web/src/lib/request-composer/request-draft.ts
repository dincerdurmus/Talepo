/**
 * YARIM KALAN TALEP TASLAĞI (kurucu, 2026-12-06).
 *
 * Ölçüldü: bir kişi "oyuncu masası arıyorum" yazıp birkaç soruyu cevapladıktan
 * sonra yanlışlıkla tarayıcının geri tuşuna bastı; sayfa sormadan kapandı ve
 * yazdığı her şey kayboldu. Üye olmadan yayınlamaya çalışan kişi için zaten
 * bir taslak vardı (giriş dönüşü), ama yalnız o yolda yazılıyordu ve kişinin
 * seçtiği ürün cevaplarını (ör. "Masa ölçüsü") taşımıyordu.
 *
 * Bu modül taslağın biçimini, okunmasını ve hangi cevapların saklanacağını
 * tek yerde tutar. React bilmez; sayfa yalnız yazar ve geri yükler.
 */
import { FIELD_VALUE_KINDS } from "@/lib/request-composer/types";

export const REQUEST_DRAFT_KEY = "talepo:request-draft:v1";
/** Yarım kalan talep bir hafta saklanır; sonra sessizce düşer. */
export const REQUEST_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Kişinin cevap kutucuğundan seçtiği ya da yazdığı kanonik cevap. Cümleden
 * okunan bilgi buraya girmez: cümle geri yüklenince yeniden okunur.
 */
export type DraftCanonicalAnswer = {
  key: string;
  value: string;
  kind: string;
};

export type RequestDraftSnapshot = {
  v: 1;
  savedAt: number;
  pendingPublish?: boolean;
  hadPhoto?: boolean;
  photoTicket?: string;
  text: string;
  manualValues?: Record<string, string>;
  userNote?: string;
  commonDraft?: Record<string, string>;
  realEstateDraft?: { il: string; ilce: string; mahalleler: string[] };
  categoryOverride?: string | null;
  categoryLockedByUser?: boolean;
  categoryUserChoice?: unknown;
  cityTouched?: boolean;
  budgetTouched?: boolean;
  questionDisplay?: { keys: string[]; active: string | null };
  supplyAnswer?: string;
  canonicalAnswers?: DraftCanonicalAnswer[];
  answeredQuestionKeys?: string[];
  skippedQuestionKeys?: string[];
};

const ANSWER_KINDS: ReadonlySet<string> = new Set(FIELD_VALUE_KINDS);

/** Kişinin kutucuktan verdiği cevaplar; cümle kaynaklı alanlar hariç. */
export function draftAnswersFromFields(
  fields: Record<string, { kind?: string; value?: unknown; provenance?: string | null } | undefined> | null | undefined,
): DraftCanonicalAnswer[] {
  const out: DraftCanonicalAnswer[] = [];
  for (const [key, field] of Object.entries(fields ?? {})) {
    if (!field || key === "title") continue;
    if (field.provenance !== "EXPLICIT_BROWSE") continue;
    const kind = String(field.kind ?? "");
    if (!ANSWER_KINDS.has(kind)) continue;
    const value = String(field.value ?? "").trim();
    if (kind === "VALUE" && !value) continue;
    out.push({ key, value, kind });
  }
  return out;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return [...new Set(list)];
}

/**
 * Saklanan taslağı okur. Bozuk, boş ya da süresi geçmiş taslak null döner;
 * çağıran onu siler. Bilinmeyen alanlar taşınmaz.
 */
export function parseRequestDraft(
  raw: string | null | undefined,
  now: number,
  ttlMs: number = REQUEST_DRAFT_TTL_MS,
): RequestDraftSnapshot | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const draft = data as Record<string, unknown>;
  const text = typeof draft.text === "string" ? draft.text : "";
  if (!text.trim()) return null;
  const savedAt = typeof draft.savedAt === "number" ? draft.savedAt : 0;
  if (now - savedAt > ttlMs || savedAt > now + 60_000) return null;
  const canonicalAnswers = Array.isArray(draft.canonicalAnswers)
    ? (draft.canonicalAnswers as unknown[]).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        if (typeof row.key !== "string" || !row.key || row.key === "title") return [];
        if (typeof row.kind !== "string" || !ANSWER_KINDS.has(row.kind)) return [];
        const value = typeof row.value === "string" ? row.value : "";
        if (row.kind === "VALUE" && !value.trim()) return [];
        return [{ key: row.key, value, kind: row.kind }];
      })
    : undefined;
  return {
    ...(draft as unknown as RequestDraftSnapshot),
    v: 1,
    savedAt,
    text,
    canonicalAnswers,
    answeredQuestionKeys: stringList(draft.answeredQuestionKeys),
    skippedQuestionKeys: stringList(draft.skippedQuestionKeys),
  };
}

/** Taslak satırında gösterilen kısa cümle. */
export function draftPreviewText(draft: Pick<RequestDraftSnapshot, "text">, max = 70): string {
  const flat = draft.text.replace(/\s+/gu, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/**
 * Ayrılmadan önce sorulur mu? Kişi cümlesini gönderip forma girmişse ve
 * talep henüz yayınlanmamışsa evet.
 */
export function shouldGuardLeave(input: { text: string; started: boolean; published: boolean }): boolean {
  return input.started && !input.published && input.text.trim().length > 0;
}
