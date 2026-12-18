import { getDistrictsForProvince } from "@/lib/geo/turkey-districts";
import { parsePrintJob } from "./match";
import type { PrintJob } from "./types";
import type { ChatDraft } from "./chat";
export type { ChatDraft };

export type PrintingHandoff = ChatDraft & { job: PrintJob };

// A snapshot from a pilot must never resume as a broad category-only job.
// undefined = ordinary request, null = unrecognised saved pilot.
export function readPrintingHandoff(value: unknown): PrintingHandoff | null | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const job = parsePrintJob(input.job);
  if (!job || typeof input.text !== "string" || !input.text.trim() || typeof input.details !== "string") return null;
  if (input.district !== undefined && (
    typeof input.district !== "string" || !getDistrictsForProvince(job.city).includes(input.district)
  )) return null;
  if (input.city !== undefined && input.city !== job.city) return null;
  return { text: input.text, details: input.details, job, district: input.district };
}

export function printCommonFields(job: PrintJob) {
  return { quantity: `${job.quantity} ${job.unit}`, delivery: `${job.days} gün`, city: job.city };
}

export function matchesPrintingHandoff(
  handoff: PrintingHandoff,
  text: string,
  fields: ReturnType<typeof printCommonFields>,
  manual: Record<string, string>,
) {
  const expected = printCommonFields(handoff.job);
  const finish = handoff.job.operations.find(item => item === "Mat selefon" || item === "Parlak selefon");
  return text.trim() === handoff.text.trim() &&
    fields.quantity === expected.quantity && fields.delivery === expected.delivery && fields.city === expected.city &&
    !manual.productType && !manual.boxType &&
    (!manual.lamination || manual.lamination === (finish ?? "Yok"));
}
