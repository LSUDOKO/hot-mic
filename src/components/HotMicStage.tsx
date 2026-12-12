"use client";

import { BuiltinActionType, type ActionEvent } from "@openuidev/react-lang";
import { useCallback, useReducer, useRef, useState } from "react";
import { HudCard } from "@/components/HudCard";
import { Webcam } from "@/components/Webcam";
import { BurnError, streamBurn } from "@/lib/burn-client";
import { cardsReducer, type Card } from "@/lib/cards";

let seq = 0;
const newId = () => `card-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function HotMicStage() {
  const [cards, dispatch] = useReducer(cardsReducer, []);
  const [typed, setTyped] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllers = useRef(new Map<string, AbortController>());

  const burn = useCallback(async (utterance: string, opts?: { history?: Card["history"]; replaces?: string }) => {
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
      );
      dispatch({ type: "text", id, program });
      dispatch({ type: "done", id });
      setNotice(null);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const message = e instanceof BurnError ? e.message : "Network error";
      dispatch({ type: "error", id, error: message });
      if (e instanceof BurnError && e.type === "missing_key") setNotice(message);
    } finally {
      controllers.current.delete(id);
    }
  }, []);

  const onAction = useCallback((card: Card, event: ActionEvent) => {
    if (event.type === BuiltinActionType.OpenUrl) {
      window.open(String(event.params?.url), "_blank", "noopener,noreferrer");
    }
  }, []);

  const dismiss = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
    dispatch({ type: "dismiss", id });
  }, []);

  return (
    <main className="stage">
      <Webcam ref={videoRef} />

      <section className="stage-cards" aria-label="Hot Mic cards" aria-live="polite">
        {cards.map((card) => (
          <HudCard key={card.id} card={card} onAction={onAction} onDismiss={dismiss} />
        ))}
      </section>

      <header className="stage-brand">
        <span className="stage-brand__dot" aria-hidden />
        Hot Mic
      </header>

      {notice ? (
        <div className="stage-notice" role="status">
          {notice}
        </div>
      ) : null}

      <form
        className="stage-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void burn(typed);
          setTyped("");
        }}
      >
        <input
          className="stage-bar__input"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Type what you’d say… e.g. “sales went from 40 to 90 this quarter”"
          aria-label="Say something"
        />
        <button className="stage-bar__burn" type="submit" disabled={!typed.trim()}>
          Burn
        </button>
      </form>
    </main>
  );
}
