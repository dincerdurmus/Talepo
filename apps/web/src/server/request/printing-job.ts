import { guidedComposerEnabled } from "@/lib/printing/enabled";
import { knownProvince, type CompanyMatchPreference } from "@/lib/monetization/company-match-preference";
import { matchPrinting, parsePrintJob } from "@/lib/printing/match";
import type { PrintJob } from "@/lib/printing/types";

// The single brain and the buyer still own category selection. This extension
// can only narrow the recipients of a confirmed printing order.
export function incomingPrintJob(
  value: unknown, categorySlug: string, city: string, issues: string[],
): PrintJob | undefined {
  if (value === undefined) return;
  const job = parsePrintJob(value);
  if (!guidedComposerEnabled() || categorySlug !== "printing" || !job) {
    issues.push("Matbaa siparişinin ürün ve üretim bilgilerini doğrulayın.");
    return;
  }
  if (knownProvince(city) !== job.city) issues.push("Matbaa siparişinin teslim ili konumla eşleşmiyor.");
  return job;
}

// Never accept routing instructions hidden inside a client projection.
export function omitPrintJob<T extends object>(projection: T | null): T | undefined {
  if (!projection) return;
  if (!Object.hasOwn(projection, "printingJob")) return projection;
  const clean = { ...projection };
  Reflect.deleteProperty(clean, "printingJob");
  return clean;
}

type StoredRequest = {
  category: { slug?: string };
  city: string | null;
  discoveryProjection?: unknown;
  deadlineAt?: Date | null;
};

// undefined = old flow, null = marked job that requires confirmation.
// Do not consult the pilot flag here. Disabling new pilot orders cannot remove
// constraints on old ones, even on retries, recovery or backfill.
export function readPrintingJob(request: StoredRequest, now = new Date()): PrintJob | null | undefined {
  const p = request.discoveryProjection;
  if (!p || typeof p !== "object" || !Object.hasOwn(p, "printingJob")) return;
  if (request.category.slug !== "printing") return null;
  const job = parsePrintJob((p as Record<string, unknown>).printingJob);
  if (!job || knownProvince(request.city) !== job.city) return null;
  if (!request.deadlineAt) return job;
  const days = Math.ceil((request.deadlineAt.getTime() - now.getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days < 1) return null;
  return { ...job, days: Math.min(job.days, days) };
}

export function printingAllowed(job: PrintJob | null | undefined, preference?: CompanyMatchPreference | null) {
  return job === undefined || (job !== null && matchPrinting(job, preference?.printing).status === "eligible");
}

/** A partial edit sent by an older UI must never erase the pilot marker. */
export function updatedPrintJob(
  previousProjection: unknown, submitted: PrintJob | undefined,
  category: string, city: string | null, changes: ReadonlySet<string>,
): PrintJob | null | undefined {
  if (submitted) return submitted;
  if (!previousProjection || typeof previousProjection !== "object" ||
      !Object.hasOwn(previousProjection, "printingJob")) return;
  // Quantity, variant distribution, finish or delivery edits require the
  // buyer to confirm the revised terms before any automatic re-distribution.
  if (category !== "printing" || [...changes].some(key =>
    !["Konum", "Bütçe", "Alıcının notu"].includes(key))) return null;
  const previous = parsePrintJob((previousProjection as Record<string, unknown>).printingJob);
  const province = knownProvince(city);
  return previous && province ? { ...previous, city: province } : null;
}
