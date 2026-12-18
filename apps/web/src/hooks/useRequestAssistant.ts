"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import type { AssistantView } from "@/lib/request-assistant-contract";

export function useRequestAssistant(text: string, restore: (text: string) => void, mode: "classic" | "chat" | "review" = "classic") {
  const [enabled, setEnabled] = useState(false);
  const [localPreview, setLocalPreview] = useState(false);
  const [conversation, setConversation] = useState<AssistantView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const restoreRef = useRef(restore);
  const textRef = useRef(text);
  const pendingRef = useRef(false);
  const generation = useRef(0);
  const lastText = useRef(text);
  const startIdentity = useRef<{ text: string; id: string; selectedRootCategoryId?: string } | null>(null);
  const lastAction = useRef<Record<string, unknown> | null>(null);
  useEffect(() => {
    restoreRef.current = restore; textRef.current = text;
    if (lastText.current !== text) { generation.current += 1; lastText.current = text; }
  }, [text, restore]);
  const refresh = useCallback(async (initial = false) => {
    if (mode === "review") return;
    const g = generation.current;
    try {
      const endpoint = mode === "classic" ? "/api/request-assistant"
        : initial ? "/api/request-assistant?status=1" : "/api/request-assistant?id=" + startIdentity.current?.id;
      const r = await fetch(endpoint, { cache: "no-store" }); const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.message || "Kayıt yüklenemedi.");
      setEnabled(data.enabled === true);
      setLocalPreview(data.localPreview === true);
      if (g !== generation.current || (mode === "chat" && initial)) return;
      const view = data.conversation as AssistantView | null;
      if (view && initial && !textRef.current.trim()) restoreRef.current(view.buyerText);
      if (!view || !textRef.current.trim() || view.buyerText === textRef.current) setConversation(view);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Kayıt yüklenemedi."); }
  }, [mode]);
  useEffect(() => {
    // External persisted state is loaded once, never an inference on keystrokes.
    const timer = setTimeout(() => { void refresh(true); }, 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (conversation?.status !== "working") return;
    const timer = setInterval(() => { void refresh(); }, 4000);
    return () => clearInterval(timer);
  }, [conversation?.status, refresh]);
  const send = useCallback(async (body: Record<string, unknown>) => {
    if (pendingRef.current) return;
    pendingRef.current = true; setBusy(true); setError(""); lastAction.current = body;
    const source = textRef.current;
    try {
      const r = await fetch("/api/request-assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.message || "İşlem tamamlanamadı.");
      if (source === textRef.current) setConversation(data.conversation);
      lastAction.current = null;
    } catch (e) { if (source === textRef.current) setError(e instanceof Error ? e.message : "İşlem tamamlanamadı."); }
    finally { pendingRef.current = false; setBusy(false); }
  }, []);
  const current = conversation?.buyerText === text ? conversation : null;
  const clear = useCallback(() => {
    generation.current += 1;
    startIdentity.current = null;
    lastAction.current = null;
    setConversation(null);
    setError("");
  }, []);
  const start = useCallback((selectedRootCategoryId?: string, trialOnly = false) => {
    if (!enabled || current || textRef.current.trim().length < 5) return;
    if (!startIdentity.current || startIdentity.current.text !== textRef.current || startIdentity.current.selectedRootCategoryId !== selectedRootCategoryId) startIdentity.current = { text: textRef.current, id: crypto.randomUUID(), selectedRootCategoryId };
    void send({ action: "start", ...startIdentity.current, trialOnly, maxCost: trialOnly ? 0 : MAIRA_COSTS.request });
  }, [enabled, current, send]);
  const answer = useCallback((answer: string, skipped = false) => {
    if (!current?.question || current.questionsManagedByApp || current.status !== "ready") return;
    void send({ action: "answer", id: current.id, revision: current.revision, pendingId: current.question.id, actionId: crypto.randomUUID(), text: answer, skipped });
  }, [current, send]);
  const retry = useCallback((trialOnly = false) => {
    const consent = { trialOnly, maxCost: trialOnly ? 0 : MAIRA_COSTS.request };
    if (lastAction.current) {
      const last = lastAction.current;
      void send(last.action === "answer" ? last : { ...last, ...consent });
      return;
    }
    if (current?.status === "error") void send({ action: "retry", id: current.id, revision: current.revision, ...consent });
    else void refresh();
  }, [current, refresh, send]);
  const answerText = (current?.replies ?? current?.turns ?? []).filter((t) => !t.skipped).map((t) => `${t.question}\n${t.answer}`).join("\n\n");
  return { clear, enabled, localPreview, current, busy: busy || current?.status === "working", error, start, answer, retry, refresh, answerText };
}
