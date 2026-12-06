/** Browser-safe contract. Provider, prompts, usage and internal topic IDs stay server-side. */
export type AssistantQuestion = { id: string; text: string; reason: string; example: string; options?: string[] };
export type AssistantTurn = { question: string; answer: string; skipped: boolean };
export type AssistantView = {
  id: string; revision: number; buyerText: string;
  questionsManagedByApp: boolean;
  question: AssistantQuestion | null; turns: AssistantTurn[];
  replies: AssistantTurn[];
  remaining: number; closedCount: number;
  status: "working" | "ready" | "done" | "error";
  message: string; product: string | null;
  attributes: Record<string, unknown>; extraction: Record<string, unknown> | null;
};
