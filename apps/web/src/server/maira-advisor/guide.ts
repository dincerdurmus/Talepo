import "server-only";
import type { AdvisorGuide, AdvisorInput } from "@/lib/maira/advisor";
import { resolveEngineConfig } from "@/server/request-understanding/engine/server";
import { writeGuideWith } from "./guide-core";

/** The route reserves credits before this single, metered evaluation. */
export async function createGuide(input: AdvisorInput): Promise<AdvisorGuide> {
  return writeGuideWith(await resolveEngineConfig(), input, fetch);
}
