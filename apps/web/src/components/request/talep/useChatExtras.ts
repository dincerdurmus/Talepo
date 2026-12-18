"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMairaBalance } from "@/components/panel/useMairaBalance";
import { useRequestAssistant } from "@/hooks/useRequestAssistant";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import type { Turn } from "@/lib/printing/chat";
import type { AdvisorInput, AdvisorReport } from "@/lib/maira/advisor";
import { refineGuide } from "@/lib/maira/refine-guide";
import type { AssistantTurn } from "@/lib/request-assistant-contract";

const cost = MAIRA_COSTS.request;
const noRestore = () => {};
const skip = "Şimdilik geç";
type Stage = "preview" | "waiting" | "question" | "report";
type Session = {
  report: AdvisorReport; source: AdvisorInput; answer?: string;
  trial: boolean; balance: number;
};
const blank: AssistantTurn[] = [];

/** The advice and comparable figures belong only to the buyer. Publishing uses
 * a separate, explicit allowlist of confirmed lines, never the report itself. */
export function useChatExtras(input: AdvisorInput | null, enabled = true) {
  const { balance, refresh } = useMairaBalance();
  const availability = useRequestAssistant("", noRestore, "chat");
  const [stage, setStage] = useState<Stage>("preview");
  const [session, setSession] = useState<Session>();
  const [approved, setApproved] = useState<AssistantTurn[]>(blank);
  const [failure, setFailure] = useState("");
  const attempt = useRef<{ id: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const free = (balance?.trials.request ?? 0) > 0;
  const enough = free || (balance?.remaining ?? 0) >= cost;
  const ready = enabled && !!input;
  const visible = ready && (!!session || (availability.enabled && !!balance));
  const same = !!session && !!input && input.text === session.source.text &&
    input.category === session.source.category && input.product === session.source.product &&
    input.quantity === session.source.quantity;
  const current = same ? session : undefined;
  const stale = current && JSON.stringify(input) !== JSON.stringify(current.source);
  const step = !ready || (!current && (stage === "report" || stage === "question")) ? "preview" : stage;
  const waiting = step === "waiting";
  const guide = useMemo(() => {
    if (!current) return;
    const { source, answer, report } = current;
    return { ...report.guide, ...refineGuide(source, report.guide, answer ?? "") };
  }, [current]);
  const prompt: Turn | null = guide && step === "question" ? {
    key: "advice:use", label: "Kullanım", kind: "general", optional: true,
    question: guide.question, choices: [...new Set([...guide.choices, skip])],
  } : null;
  const dismiss = useCallback(() => { setStage("preview"); setFailure(""); }, []);
  const reset = () => {
    if (inFlight.current) return;
    setSession(undefined); setApproved(blank); dismiss(); attempt.current = null;
  };

  async function accept() {
    if (inFlight.current || step !== "preview" || current || !enough || !input || !balance || !visible) return;
    inFlight.current = true; setStage("waiting"); setFailure("");
    try {
      const key = JSON.stringify(input);
      if (attempt.current?.key !== key) attempt.current = { id: crypto.randomUUID(), key };
      const response = await fetch("/api/maira/advisor", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input, id: attempt.current.id, maxCost: free ? 0 : cost }),
      });
      const data = await response.json();
      if (!response.ok || !data.report?.guide) {
        setFailure(data.message || "Öneri hazırlanamadı."); setStage("preview"); return;
      }
      setSession({ source: input, report: data.report, trial: data.trial, balance: data.remaining });
      setApproved(blank); setStage("report");
    } catch {
      setFailure("Bağlantı kesildi. Yeniden denediğinizde aynı işlem için ikinci kez kredi alınmaz.");
      setStage("preview");
    } finally { inFlight.current = false; refresh(); }
  }

  function reply(answer: string) {
    if (!current || !prompt) return;
    setSession({ ...current, answer: answer === skip ? undefined : answer.trim() });
    setApproved(blank); setStage("report");
  }
  function apply(spec: boolean, alternative: boolean) {
    if (!guide || !current || stale) return;
    const lines: AssistantTurn[] = [];
    if (spec && guide.spec) lines.push({ question: "Teklifte belirtin", answer: guide.spec, skipped: false });
    if (alternative && guide.alternative) lines.push({ question: "Alternatif fiyat", answer: guide.alternative, skipped: false });
    setApproved(lines); dismiss();
  }

  return {
    step, waiting, prompt, guide, failure, visible, current, stale, enough, input,
    answers: current && !stale ? approved : blank,
    status: !visible ? "" : current ? (current.trial ? "Ücretsiz danışmanlık" : cost + " kredi kullanıldı") +
      " · İşlem sonrası " + current.balance.toLocaleString("tr-TR") + " kredi"
      : free ? balance?.trials.request + " ücretsiz danışmanlık hakkınız var" :
        "Bakiyeniz " + (balance?.remaining ?? 0).toLocaleString("tr-TR") + " kredi",
    consentLabel: free ? "Ücretsiz danışmanlığı başlat" : "Maira’ya danış · " + cost + " kredi",
    free, reset, dismiss, apply, accept, reply,
    choose: () => { if (!inFlight.current && current) setStage("report"); },
    askAgain: () => setStage("question"),
    keep: () => { setApproved(blank); dismiss(); },
  };
}

export type AdvisorState = ReturnType<typeof useChatExtras>;
