import { matchCompanyToRequests } from "./smart-matching";

export type RequestMatchPreview = {
  requestId: string;
  score: number;
  reasons: string[];
};

export async function batchMatchCompanyRequests(
  companyId: string,
  requestIds: string[],
): Promise<Map<string, RequestMatchPreview>> {
  const map = new Map<string, RequestMatchPreview>();
  const unique = [...new Set(requestIds)].slice(0, 50);

  for (const { requestId, score, reasons } of await matchCompanyToRequests(companyId, unique)) {
    if (score > 0) map.set(requestId, { requestId, score, reasons });
  }

  return map;
}
