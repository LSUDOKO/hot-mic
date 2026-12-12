"use client";

import { BuiltinActionType, type ActionEvent } from "@openuidev/react-lang";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { HudCard } from "@/components/HudCard";
import { Webcam } from "@/components/Webcam";
import { BurnError, streamBurn } from "@/lib/burn-client";
import { cardsReducer, type Card } from "@/lib/cards";
import { gate } from "@/lib/trigger";
import { useSpeech } from "@/hooks/useSpeech";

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

  // Push-to-burn: press B to force the last thing you said onto the screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.key.toLowerCase() === "b" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const text = speech.interim || lastHeard.current;
        if (text) {
          lastBurnAt.current = Date.now();
          setGateNote("burning · push-to-burn");
          void burn(text);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [burn, speech.interim]);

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

      {speech.interim ? (
        <div className="stage-caption" aria-live="off">
          {speech.interim}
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
        <button
          type="button"
          className={`stage-bar__mic${speech.status === "listening" ? " is-on" : ""}`}
          onClick={() => (speech.status === "listening" ? speech.stop() : speech.start())}
          aria-pressed={speech.status === "listening"}
          title="Listen to the call (Web Speech API)"
          data-pinchable
        >
          {speech.status === "listening" ? "● Live" : "Mic"}
        </button>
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
        <span className="stage-bar__status" data-testid="speech-status">
          {speech.status === "unsupported"
            ? "Speech needs Chrome or Edge"
            : speech.status === "blocked"
              ? "Mic blocked"
              : speech.status === "error"
                ? "Mic error, retrying"
                : gateNote || (speech.status === "listening" ? "listening" : "press Mic, or type")}
        </span>
      </form>
    </main>
  );
}
