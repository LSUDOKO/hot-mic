"use client";

import { useEffect, useRef, useState } from "react";
import { HudCard } from "@/components/HudCard";
import { Webcam } from "@/components/Webcam";
import { useHotMic } from "@/hooks/useHotMic";
import { usePinch } from "@/hooks/usePinch";

export function HotMicStage() {
  const { cards, burn, burnNow, onAction, dismiss, clear, decisions, notice, gateNote, speech } = useHotMic();
  const [typed, setTyped] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Stage mode (S): hide the controls so OBS captures only camera + cards.
  const [stage, setStage] = useState(false);

  // Keys: B burns the last thing you said, S toggles stage mode, Esc clears cards.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "s") setStage((v) => !v);
      if (k === "escape") clear();
      if (k === "b") burnNow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [burnNow, clear]);

  /* ---------------- air pinch (MediaPipe hand tracking) */
  const [hands, setHands] = useState(false);
  const pinch = usePinch(videoRef, hands);

  return (
    <main className={`stage${stage ? " is-stage" : ""}`}>
      <Webcam ref={videoRef} />

      <section className="stage-cards" aria-label="Hot Mic cards" aria-live="polite">
        {cards.map((card) => (
          <HudCard key={card.id} card={card} onAction={onAction} onDismiss={dismiss} />
        ))}
      </section>

      {decisions.length ? (
        <aside className="stage-rail" aria-label="Decisions">
          <div className="stage-rail__title">Decided</div>
          {decisions.map((d) => (
            <div key={d.id} className="stage-rail__item" data-testid="decision">
              {d.text}
              {d.slack ? <span className="stage-rail__sent">sent to Slack</span> : null}
            </div>
          ))}
        </aside>
      ) : null}

      {pinch.cursor ? (
        <div
          className={`stage-cursor${pinch.cursor.pinched ? " is-pinched" : ""}`}
          style={{ transform: `translate(${pinch.cursor.x}px, ${pinch.cursor.y}px)` }}
          aria-hidden
        />
      ) : null}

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
        <button
          type="button"
          className={`stage-bar__mic${hands ? " is-on" : ""}`}
          onClick={() => setHands((h) => !h)}
          aria-pressed={hands}
          title="Pinch in the air to click cards (MediaPipe hand tracking)"
        >
          {pinch.status === "loading" ? "Loading…" : hands ? "✋ On" : "Hands"}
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
            : pinch.status === "error"
              ? "Hand tracking failed to load"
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
