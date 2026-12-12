"use client";

import { BuiltinActionType, type ActionEvent } from "@openuidev/react-lang";
import { useCallback, useReducer, useRef, useState } from "react";
import { BurnError, streamBurn } from "@/lib/burn-client";
import { cardsReducer, type Card } from "@/lib/cards";
import { gate } from "@/lib/trigger";
import { useSpeech } from "@/hooks/useSpeech";

let seq = 0;
const newId = () => `card-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export type Decision = { id: string; text: string; slack?: boolean };

/**
 * The Hot Mic loop, shared by the web stage and the Meet extension:
 * speech -> trigger gate -> streamed OpenUI card -> card actions.
 * `apiBase` is "" on the web app and the deployed backend in the extension.
 */
export function useHotMic(apiBase = "") {
  const [cards, dispatch] = useReducer(cardsReducer, []);
  const [notice, setNotice] = useState<string | null>(null);
  const controllers = useRef(new Map<string, AbortController>());

  const burn = useCallback(
    async (utterance: string, opts?: { history?: Card["history"]; replaces?: string }) => {
      const text = utterance.trim();
      if (!text) return;
      const id = newId();
      const ctrl = new AbortController();
      controllers.current.set(id, ctrl);
      if (opts?.replaces) controllers.current.get(opts.replaces)?.abort();
      dispatch({ type: "start", id, utterance: text, history: opts?.history, replaces: opts?.replaces });
      try {
        const program = await streamBurn(
          { utterance: text, history: opts?.history },
          (p) => dispatch({ type: "text", id, program: p }),
          ctrl.signal,
          apiBase,
        );
        dispatch({ type: "text", id, program });
        dispatch({ type: "done", id });
        setNotice(null);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        const message = e instanceof BurnError ? e.message : "Network error";
        dispatch({ type: "error", id, error: message });
        if (e instanceof BurnError && (e.type === "missing_key" || e.status === 429)) setNotice(message);
      } finally {
        controllers.current.delete(id);
      }
    },
    [apiBase],
  );

  /* ---------------- actions fired from inside OpenUI cards */
  const [decisions, setDecisions] = useState<Decision[]>([]);

  const logDecision = useCallback(
    async (text: string, card: Card) => {
      const id = newId();
      setDecisions((d) => [{ id, text }, ...d].slice(0, 6));
      const res = await fetch(`${apiBase}/api/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: text, card: card.utterance.slice(0, 120) }),
      }).catch(() => null);
      if (res?.status === 200) setDecisions((d) => d.map((x) => (x.id === id ? { ...x, slack: true } : x)));
    },
    [apiBase],
  );

  const onAction = useCallback(
    (card: Card, event: ActionEvent) => {
      switch (event.type) {
        case BuiltinActionType.ContinueConversation: {
          // Refine: the card's own program goes back as history, and the new
          // card replaces it in place.
          const ask = [event.humanFriendlyMessage, event.params?.context].filter(Boolean).join(" ").trim();
          const history: Card["history"] = [
            ...card.history,
            { role: "user" as const, content: card.utterance },
            { role: "assistant" as const, content: card.program },
          ].slice(-6);
          void burn(ask || "Refine this card", { history, replaces: card.id });
          break;
        }
        case BuiltinActionType.OpenUrl: {
          const url = String(event.params?.url ?? "");
          if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
          break;
        }
        case "LogDecision": {
          const text = String(event.params?.decision ?? "").trim();
          if (text) void logDecision(text, card);
          break;
        }
      }
    },
    [burn, logDecision],
  );

  /* ---------------- live speech: every final utterance goes through the gate */
  const lastBurnAt = useRef<number | null>(null);
  const lastHeard = useRef("");
  const [gateNote, setGateNote] = useState("");

  const heard = useCallback(
    (text: string) => {
      lastHeard.current = text;
      const g = gate(text, Date.now(), lastBurnAt.current);
      if (g.burn) {
        lastBurnAt.current = Date.now();
        setGateNote(`burning · ${g.reason}`);
        void burn(g.text);
      } else {
        setGateNote(g.reason === "cooldown" ? `cooldown ${Math.ceil((g.waitMs ?? 0) / 1000)}s` : `skipped · ${g.reason}`);
      }
    },
    [burn],
  );
  const speech = useSpeech(heard);

  /** Push-to-burn: whatever is being said now, or the last thing said. */
  const burnNow = useCallback(() => {
    const text = speech.interim || lastHeard.current;
    if (!text) return;
    lastBurnAt.current = Date.now();
    setGateNote("burning · push-to-burn");
    void burn(text);
  }, [burn, speech.interim]);

  const dismiss = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
    dispatch({ type: "dismiss", id });
  }, []);
  const clear = useCallback(() => dispatch({ type: "clear" }), []);

  return { cards, burn, burnNow, onAction, dismiss, clear, decisions, notice, gateNote, speech };
}
