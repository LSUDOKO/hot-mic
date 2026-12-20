"use client";

import { BuiltinActionType, type ActionEvent } from "@openuidev/react-lang";
import { useCallback, useEffect, useRef, useState } from "react";
import { BurnError, streamBurn } from "@/lib/burn-client";
import { MAX_BODY_BYTES } from "@/lib/burn-request";
import { cardsReducer, type Card, type CardAction, type InteractionState } from "@/lib/cards";
import { compatibleState, validateProgram } from "@/lib/generation";
import { makeSession, readSession, sessionMarkdown, SESSION_KEY, MAX_SESSION_CARDS, MAX_SESSION_BYTES, type Session, type Decision } from "@/lib/session";
import { gate } from "@/lib/trigger";
import { useSpeech } from "@/hooks/useSpeech";

export type { Decision } from "@/lib/session";
let seq = 0;
const newId = () => `card-${Date.now().toString(36)}-${(seq++).toString(36)}`;
type Attempt = { text: string; history?: Card["history"]; replaces?: string };

export function useHotMic(apiBase = "") {
  const [cards, setCards] = useState<Card[]>([]);
  const current = useRef<Card[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const controllers = useRef(new Map<string, AbortController>());
  const attempts = useRef(new Map<string, Attempt>());
  const deliveryControllers = useRef(new Set<AbortController>());
  const [mode, setMode] = useState<"unknown" | "demo" | "gateway">("unknown");
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [sessionCards, setSessionCards] = useState<Card[]>([]);
  const archive = useRef<Card[]>([]);
  const [saving, setSavingState] = useState(false);
  const [savedSession, setSavedSession] = useState<Session | null>(null);

  const remember = useCallback((list: Card[]) => {
    const completed = list.filter((c) => c.committed || c.status === "done");
    if (!completed.length) return;
    const ids = new Set(completed.map((c) => c.id));
    archive.current = [...archive.current.filter((c) => !ids.has(c.id)), ...completed.map((c) => ({ ...c, status: "done" as const, candidate: undefined, requestId: undefined }))].slice(-MAX_SESSION_CARDS);
    setSessionCards(archive.current);
  }, []);

  const dispatch = useCallback((action: CardAction) => {
    const before = current.current;
    const next = cardsReducer(before, action);
    current.current = next;
    setCards(next);
    for (const c of before) {
      if (!next.some((n) => n.id === c.id)) {
        controllers.current.get(c.id)?.abort();
        controllers.current.delete(c.id);
        attempts.current.delete(c.id);
      }
    }
    if (action.type === "dismiss" || action.type === "clear" || action.type === "start") remember(before);
    if (["done", "state", "undo", "bookmark", "restore"].includes(action.type)) remember(next);
  }, [remember]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        try { setSavedSession(readSession(localStorage)); }
        catch { setNotice("Local storage is unavailable. Export still works."); }
      }
    });
    const pending = controllers.current;
    const deliveries = deliveryControllers.current;
    return () => {
      active = false;
      pending.forEach((c) => c.abort());
      pending.clear();
      deliveries.forEach((c) => c.abort());
      deliveries.clear();
    };
  }, []);

  const latestSession = useRef({ cards: sessionCards, decisions });
  useEffect(() => { latestSession.current = { cards: sessionCards, decisions }; }, [sessionCards, decisions]);
  useEffect(() => {
    if (!saving) return;
    let previous = "";
    const persist = () => {
      const snapshot = latestSession.current;
      const content = JSON.stringify(snapshot);
      if (content === previous) return;
      const session = makeSession(snapshot.cards, snapshot.decisions);
      const serialized = JSON.stringify(session);
      if (new TextEncoder().encode(serialized).length > MAX_SESSION_BYTES) {
        setNotice("This session is too large to save locally. Export it instead.");
        return;
      }
      if (!readSession({ getItem: () => serialized })) {
        setNotice("This session contains a card that cannot be restored locally. Export it instead.");
        return;
      }
      try {
        localStorage.setItem(SESSION_KEY, serialized);
        previous = content; setSavedSession(session);
      } catch { setNotice("This browser could not save the session. Export it instead."); }
    };
    const first = setTimeout(persist, 0);
    const interval = setInterval(persist, 1000);
    return () => { clearTimeout(first); clearInterval(interval); };
  }, [saving]);

  const burn = useCallback(async (utterance: string, opts?: { history?: Card["history"]; replaces?: string }) => {
    const text = utterance.trim();
    if (!text) return;
    if (text.length > 600) { setNotice("Keep a burn or refinement under 600 characters."); return; }
    const old = opts?.replaces ? current.current.find((c) => c.id === opts.replaces) : undefined;
    if (opts?.replaces && !old) return;
    const id = old?.id ?? newId();
    const requestId = newId();
    controllers.current.get(id)?.abort();
    const ctrl = new AbortController();
    controllers.current.set(id, ctrl);
    attempts.current.set(id, { text, history: opts?.history, replaces: old?.id });
    dispatch({ type: "start", id, requestId, utterance: text, history: opts?.history, replaces: old?.id });
    const ownsRequest = () => !ctrl.signal.aborted && controllers.current.get(id) === ctrl && current.current.some((c) => c.id === id && c.requestId === requestId);
    try {
      const program = await streamBurn({ utterance: text, history: opts?.history }, (p) => {
        if (ownsRequest()) dispatch({ type: "text", id, requestId, program: p });
      }, ctrl.signal, apiBase, (value) => { if (ownsRequest()) setMode(value); },
      (source) => { if (ownsRequest()) dispatch({ type: "source", id, source }); });
      if (!ownsRequest()) return;
      const error = validateProgram(program);
      if (error) throw new BurnError(error, 422, "invalid_program");
      const latest = current.current.find((c) => c.id === id)!;
      dispatch({ type: "text", id, requestId, program });
      dispatch({ type: "done", id, requestId, formState: old ? compatibleState(old.program, program, latest.formState ?? {}) : {} });
      setNotice(null);
    } catch (e) {
      if (!ownsRequest()) return;
      const message = e instanceof Error ? e.message : "Network error";
      dispatch({ type: "error", id, requestId, error: message });
      if (e instanceof BurnError && (e.type === "missing_key" || e.status === 429)) setNotice(message);
    } finally {
      if (controllers.current.get(id) === ctrl) controllers.current.delete(id);
    }
  }, [apiBase, dispatch]);

  const cancel = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    dispatch({ type: "cancel", id });
  }, [dispatch]);
  const refine = useCallback((card: Card, text: string) => {
    const latest = current.current.find((c) => c.id === card.id);
    if (!latest?.committed && latest?.status !== "done") return;
    const state = JSON.stringify(latest.formState ?? {});
    const history: Card["history"] = [...latest.history, {
      role: "user" as const, content: `${latest.lastAsk ?? latest.utterance}\nPresenter interaction state: ${state}`.slice(0, 6000),
    }, { role: "assistant" as const, content: latest.program }].slice(-6);
    const bytes = () => new TextEncoder().encode(JSON.stringify({ utterance: text, history })).length;
    while (history.length > 2 && bytes() > MAX_BODY_BYTES) history.splice(0, 2);
    if (bytes() > MAX_BODY_BYTES || latest.program.length > 6000) {
      setNotice("This card and its state are too large to refine. Export it or create a smaller card.");
      return;
    }
    return burn(text, { history, replaces: latest.id });
  }, [burn]);
  const retry = useCallback((card: Card) => {
    const attempt = attempts.current.get(card.id);
    if (!attempt) return burn(card.utterance, { replaces: card.committed ? card.id : undefined });
    if (attempt.replaces) return burn(attempt.text, { history: attempt.history, replaces: card.id });
    dispatch({ type: "dismiss", id: card.id });
    return burn(attempt.text, { history: attempt.history });
  }, [burn, dispatch]);
  const undo = useCallback((id: string) => { cancel(id); dispatch({ type: "undo", id }); }, [cancel, dispatch]);
  const bookmark = useCallback((id: string) => {
    if (current.current.some((c) => c.id === id)) dispatch({ type: "bookmark", id });
    else { archive.current = archive.current.map((c) => c.id === id ? { ...c, bookmarked: !c.bookmarked } : c); setSessionCards(archive.current); }
  }, [dispatch]);
  const updateState = useCallback((id: string, state: InteractionState) => {
    const c = current.current.find((c) => c.id === id);
    if (c && JSON.stringify(c.formState ?? {}) !== JSON.stringify(state)) dispatch({ type: "state", id, state });
  }, [dispatch]);
  const dismiss = useCallback((id: string) => dispatch({ type: "dismiss", id }), [dispatch]);
  const clear = useCallback(() => dispatch({ type: "clear" }), [dispatch]);

  const logDecision = useCallback(async (text: string, card: Card) => {
    const id = newId();
    const ctrl = new AbortController();
    deliveryControllers.current.add(ctrl);
    setDecisions((d) => [{ id, text: text.slice(0, 600), delivery: "sending" as const }, ...d].slice(0, 24));
    try {
      const response = await fetch(`${apiBase}/api/decision`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: text.slice(0, 600), card: card.utterance.slice(0, 120) }), signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(8000)]) });
      if (!ctrl.signal.aborted) setDecisions((d) => d.map((x) => x.id === id ? { ...x, delivery: response.status === 204 ? "local" : response.ok ? "sent" : "failed", slack: response.status === 200 } : x));
    } catch {
      if (!ctrl.signal.aborted) setDecisions((d) => d.map((x) => x.id === id ? { ...x, delivery: "failed" } : x));
    } finally { deliveryControllers.current.delete(ctrl); }
  }, [apiBase]);

  const onAction = useCallback((card: Card, event: ActionEvent) => {
    switch (event.type) {
      case BuiltinActionType.ContinueConversation: {
        const context = event.params?.context;
        const ask = [event.humanFriendlyMessage, typeof context === "string" ? context : context ? JSON.stringify(context) : ""].filter(Boolean).join(" ").trim();
        void refine(card, ask || "Refine this card");
        break;
      }
      case BuiltinActionType.OpenUrl: {
        try { const url = new URL(String(event.params?.url ?? "")); if (["http:", "https:"].includes(url.protocol)) window.open(url.href, "_blank", "noopener,noreferrer"); } catch { /* Only absolute web links can be opened. */ }
        break;
      }
      case "LogDecision": {
        const text = String(event.params?.decision ?? "").trim();
        if (text) void logDecision(text, card);
        break;
      }
    }
  }, [refine, logDecision]);

  const setSaving = useCallback((value: boolean) => {
    setSavingState(value);
    if (!value) {
      try { localStorage.removeItem(SESSION_KEY); setSavedSession(null); }
      catch { setNotice("This browser could not discard its saved session."); }
    }
  }, []);
  const discardSession = useCallback(() => setSaving(false), [setSaving]);
  const restoreSession = useCallback(() => {
    if (!savedSession) return;
    controllers.current.forEach((c) => c.abort());
    controllers.current.clear();
    archive.current = savedSession.cards;
    setSessionCards(archive.current);
    setDecisions(savedSession.decisions);
    dispatch({ type: "restore", cards: savedSession.cards });
  }, [savedSession, dispatch]);
  const restoreCard = useCallback((card: Card) => {
    if (validateProgram(card.program)) { setNotice("This saved card is not compatible with the current library."); return; }
    const pending = current.current.filter((c) => c.status === "streaming");
    pending.forEach((c) => { controllers.current.get(c.id)?.abort(); dispatch({ type: "cancel", id: c.id }); });
    const others = current.current.filter((c) => c.id !== card.id && (c.committed || c.status === "done"));
    dispatch({ type: "restore", cards: [...others, card] });
  }, [dispatch]);
  const exportSession = useCallback((format: "json" | "markdown") => {
    const session = makeSession(archive.current, decisions);
    const content = format === "json" ? JSON.stringify(session, null, 2) : sessionMarkdown(session);
    const url = URL.createObjectURL(new Blob([content], { type: format === "json" ? "application/json" : "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `hot-mic-session.${format === "json" ? "json" : "md"}`;
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [decisions]);

  const lastBurnAt = useRef<number | null>(null);
  const lastHeard = useRef("");
  const [gateNote, setGateNote] = useState("");
  const heard = useCallback((text: string) => {
    lastHeard.current = text;
    const g = gate(text, Date.now(), lastBurnAt.current);
    if (g.burn) { lastBurnAt.current = Date.now(); setGateNote(`burning · ${g.reason}`); void burn(g.text); }
    else setGateNote(g.reason === "cooldown" ? `cooldown ${Math.ceil((g.waitMs ?? 0) / 1000)}s` : `skipped · ${g.reason}`);
  }, [burn]);
  const speech = useSpeech(heard);
  const burnNow = useCallback(() => {
    const text = speech.interim || lastHeard.current;
    if (!text) return;
    lastBurnAt.current = Date.now(); setGateNote("burning · push-to-burn"); void burn(text);
  }, [burn, speech.interim]);

  return { cards, burn, burnNow, onAction, dismiss, clear, decisions, notice, gateNote, speech, cancel, retry, refine, undo, bookmark,
    updateState, mode, sessionCards, saving, setSaving, savedSession, restoreSession, discardSession, exportSession, restoreCard };
}
