"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HudCard } from "@/components/HudCard";
import { Webcam, type WebcamState } from "@/components/Webcam";
import { useHotMic } from "@/hooks/useHotMic";
import { usePinch } from "@/hooks/usePinch";

const starters = [
  { kind: "Stat", hint: "Make the numbers clear", text: "Sales went from 40 lakh to 90 lakh this quarter" },
  { kind: "Poll", hint: "Compare a decision locally", text: "Options for the offsite: Goa, Manali or Jaipur" },
  { kind: "Split", hint: "Work out a shared budget", text: "Budget is 50 thousand for 10 people" },
  { kind: "Checklist", hint: "Keep the next steps close", text: "Checklist: confirm the brief, check the camera, share next steps" },
  { kind: "Timeline", hint: "Give the plan a shape", text: "First draft the brief, then review the design, then ship the release" },
  { kind: "Timebox", hint: "Five minutes of focus", text: "Timebox the discussion for 5 minutes" },
  { kind: "Note", hint: "Pin one useful thought", text: "Note: keep the conversation focused on the customer" },
];

export function HotMicStage() {
  const {
    cards, burn, burnNow, onAction, dismiss, clear, decisions, notice, gateNote, speech,
    cancel, retry, refine, undo, bookmark, updateState, mode,
    sessionCards, saving, setSaving, savedSession, restoreSession, discardSession, exportSession, restoreCard,
  } = useHotMic();
  const [typed, setTyped] = useState("");
  const [stage, setStage] = useState(false);
  const [placement, setPlacement] = useState("right");
  const [size, setSize] = useState("standard");
  const [focusOne, setFocusOne] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [shelf, setShelf] = useState<"history" | "bookmarks">("history");
  const [camera, setCamera] = useState<WebcamState>("idle");
  const [hands, setHands] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraChanged = useCallback((next: WebcamState) => {
    setCamera(next);
    if (next !== "live") setHands(false);
  }, []);
  const pinch = usePinch(videoRef, hands && camera === "live");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === "s") { event.preventDefault(); setStage((value) => !value); }
      if (key === "escape") { event.preventDefault(); clear(); }
      if (key === "b") { event.preventDefault(); setFocusedId(null); burnNow(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [burnNow, clear]);

  const focused = cards.find((card) => card.id === focusedId) ?? cards.at(-1);
  const focusIndex = cards.findIndex((card) => card.id === focused?.id);
  const archived = shelf === "bookmarks" ? sessionCards.filter((card) => card.bookmarked) : sessionCards;
  const generating = cards.some((card) => card.status === "streaming");
  const speechStatus = speech.status === "unsupported" ? "Speech isn’t supported here. Type a thought instead."
    : speech.status === "blocked" ? "Microphone blocked. Allow access in your browser, or type below."
    : speech.status === "error" ? "Speech recognition interrupted. Retry the mic, or keep typing."
    : speech.status === "listening" ? gateNote || "Listening · useful thoughts become cards"
    : speech.status === "starting" ? "Starting speech recognition…"
    : "Microphone off · type to create a card";

  return (
    <main className={`stage${stage ? " is-stage" : ""}${focusOne ? " is-focused" : ""}`} data-placement={placement} data-size={size}>
      <header className="studio-header">
        <div className="stage-brand"><span className="stage-brand__mark" aria-hidden><svg viewBox="0 0 64 64" fill="none"><rect x="20" y="6" width="20" height="32" rx="10" fill="#eceee7"/><path d="M25 17h10M25 23h10M25 29h7" stroke="#000" strokeWidth="3" strokeLinecap="round"/><path d="M13 30a17 17 0 0 0 34 0M30 47v8M21 57h18" stroke="#eceee7" strokeWidth="4" strokeLinecap="round"/><circle cx="42" cy="10" r="6" fill="#e5383b"/><path d="M50 3l-3 3M53 10h-4M49 16l-2-2" stroke="#ff6b6b" strokeWidth="2.4" strokeLinecap="round"/></svg></span><h1>Hot Mic<span>Wildcard studio</span></h1></div>
        <div className="studio-header__right">
          <span className="studio-mode" data-mode={mode} role="status"><span aria-hidden />{mode === "gateway" ? "Gateway live" : mode === "demo" ? "Demo mode" : "Not connected"}</span>
          <span className="studio-header__label">A thought, made tangible.</span>
        </div>
      </header>

      <div className="studio-workspace">
        <section className="studio-preview" aria-label="Studio preview">
          <div className="studio-scene">
            <div><span className="studio-eyebrow">01 / Stage</span><h2>Local preview</h2></div>
            <button type="button" className="studio-button" onClick={() => setStage(true)} title="Clean stage (S)">Enter clean stage</button>
          </div>
          <div className="studio-scene__settings" aria-label="Scene controls">
            <label>Placement<select aria-label="Card placement" value={placement} onChange={(event) => setPlacement(event.target.value)}><option value="left">Left</option><option value="right">Right</option></select></label>
            <label>Card size<select aria-label="Card size" value={size} onChange={(event) => setSize(event.target.value)}><option value="compact">Compact</option><option value="standard">Standard</option><option value="large">Large</option></select></label>
            <button type="button" className="studio-button" aria-pressed={focusOne} onClick={() => setFocusOne((value) => !value)}>Focus one card</button>
            <button type="button" className="studio-button studio-button--quiet" disabled={!cards.length} onClick={clear} title="Clear visible cards (Esc)">Clear stage</button>
          </div>

          <div className="studio-canvas">
            <Webcam ref={videoRef} onState={cameraChanged} />
            <section className="stage-cards" aria-label="Hot Mic cards" aria-live="polite" aria-relevant="additions">
              {cards.map((card) => (
                <div key={card.id} className="stage-card-slot" data-focused={card.id === focused?.id}>
                  <HudCard card={card} onAction={onAction} onDismiss={dismiss} onState={updateState} onCancel={cancel} onRetry={retry} onRefine={refine} onUndo={undo} onBookmark={bookmark} />
                </div>
              ))}
            </section>
            {cards.length > 0 && <nav className="stage-card-nav" aria-label="Card navigation">
              <button type="button" disabled={focusIndex <= 0} onClick={() => setFocusedId(cards[focusIndex - 1]?.id ?? null)} aria-label="Previous card">←</button>
              {cards.map((card, index) => <button type="button" key={card.id} aria-label={`Focus card ${index + 1}`} aria-pressed={card.id === focused?.id} onClick={() => setFocusedId(card.id)}>{index + 1}</button>)}
              <button type="button" disabled={focusIndex >= cards.length - 1} onClick={() => setFocusedId(cards[focusIndex + 1]?.id ?? null)} aria-label="Next card">→</button>
            </nav>}
            {speech.interim && <div className="stage-caption" aria-live="off">{speech.interim}</div>}
          </div>
          <div className="studio-preview__foot"><span>Local camera + interactive cards. Not broadcast to a call.</span><span><kbd>B</kbd> Burn speech <kbd>S</kbd> Clean stage <kbd>Esc</kbd> Clear</span></div>
        </section>

        <aside className="studio-session" aria-label="Session panel">
          <div className="studio-panel-heading"><span className="studio-eyebrow">02 / Session</span><h2>Keep what matters.</h2><p>Decisions and cards, in one place.</p></div>
          <section className="stage-rail" aria-label="Decisions">
            <h3 className="stage-rail__title">Decisions <span>{decisions.length}</span></h3>
            {decisions.length ? <ol>{decisions.map((decision) => <li key={decision.id} className="stage-rail__item" data-testid="decision">
              <p>{decision.text}</p><span className="stage-rail__sent" data-delivery={decision.delivery}>{decision.delivery === "sent" ? "Sent to Slack" : decision.delivery === "sending" ? "Checking delivery…" : decision.delivery === "failed" ? "Slack delivery failed · retained locally" : "Local decision · not sent to Slack"}</span>
            </li>)}</ol> : <p className="studio-empty">No decisions yet. Use a card’s decision action to capture the outcome here.</p>}
          </section>
          <section className="studio-shelf" aria-label="Session cards">
            <div className="studio-shelf__tabs" aria-label="Session card filters">
              <button type="button" aria-pressed={shelf === "history"} onClick={() => setShelf("history")}>History <span>{sessionCards.length}</span></button>
              <button type="button" aria-pressed={shelf === "bookmarks"} onClick={() => setShelf("bookmarks")}>Bookmarks <span>{sessionCards.filter((card) => card.bookmarked).length}</span></button>
            </div>
            {archived.length ? <ol className="studio-shelf__list">{[...archived].reverse().map((card) => {
              const visible = cards.some((item) => item.id === card.id);
              return <li key={card.id} data-testid="session-card"><p title={card.utterance}>{card.utterance}</p><div><span>{visible ? "On stage" : card.status === "done" ? "Ready to restore" : card.status}</span><button type="button" className="studio-text-button" aria-pressed={Boolean(card.bookmarked)} aria-label={`${card.bookmarked ? "Unbookmark" : "Bookmark"} session card: ${card.utterance}`} onClick={() => bookmark(card.id)}>{card.bookmarked ? "Bookmarked" : "Bookmark"}</button><button type="button" className="studio-text-button" disabled={visible || !card.program || card.status !== "done"} onClick={() => { restoreCard(card); setFocusedId(card.id); }}>Restore</button></div></li>;
            })}</ol> : <p className="studio-empty">{shelf === "bookmarks" ? "Bookmark a useful card to find it here." : "Your cards will appear here. Clearing the stage keeps your session history."}</p>}
          </section>
          <section className="studio-save" aria-label="Session storage">
            <label className="studio-save__toggle"><input type="checkbox" checked={saving} onChange={(event) => setSaving(event.target.checked)} />Save this session on this device</label>
            <p>Opt-in local storage. Cards and decisions only; no camera or audio recordings.</p>
            {savedSession && <div className="studio-save__restore"><span>A saved session is available.</span><button type="button" className="studio-text-button" onClick={restoreSession}>Restore saved session</button></div>}
            <div className="studio-save__actions"><button type="button" className="studio-button" disabled={!sessionCards.length && !decisions.length} onClick={() => exportSession("json")}>Export JSON</button><button type="button" className="studio-button" disabled={!sessionCards.length && !decisions.length} onClick={() => exportSession("markdown")}>Export Markdown</button><button type="button" className="studio-text-button" disabled={!savedSession && !saving} onClick={discardSession}>Discard local save</button></div>
          </section>
        </aside>

        <section className="studio-compose" aria-label="Create a card">
          <div className="studio-compose__heading"><div><span className="studio-eyebrow">03 / Spark</span><h2>Give the conversation a shape.</h2></div><span>{generating ? "Creating a card…" : "Speak naturally. Or type it."}</span></div>
          <form className="stage-bar" onSubmit={(event) => { event.preventDefault(); if (!typed.trim()) return; setFocusedId(null); void burn(typed); setTyped(""); }}>
            <label htmlFor="studio-thought">Say something<span>A number, a decision, a next step.</span></label>
            <div className="stage-bar__row"><input id="studio-thought" className="stage-bar__input" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Sales went from 40 to 90 this quarter…" aria-label="Say something" maxLength={600} autoComplete="off" enterKeyHint="send" /><button className="stage-bar__burn" type="submit" disabled={!typed.trim()}>Burn</button></div>
            <div className="stage-bar__tools"><button type="button" className={`stage-bar__mic${speech.status === "listening" ? " is-on" : ""}`} onClick={() => ["listening", "starting"].includes(speech.status) ? speech.stop() : speech.start()} aria-pressed={["listening", "starting"].includes(speech.status)} disabled={speech.status === "unsupported"} data-pinchable>{["listening", "starting"].includes(speech.status) ? "Stop mic" : "Start mic"}</button><button type="button" className={`stage-bar__mic${hands ? " is-on" : ""}`} disabled={camera !== "live"} onClick={() => setHands((value) => !value)} aria-pressed={hands} title="Camera must be on. Hand tracking loads a model to control cards with a pinch.">{pinch.status === "loading" ? "Loading hands…" : hands ? "Hands on" : "Hands off"}</button><span className="stage-bar__status" data-testid="speech-status">{speechStatus}{hands && pinch.status === "error" ? " · Hand tracking failed. Toggle hands to retry." : ""}</span></div>
            <p className="studio-disclosure">Speech recognition may process audio using your browser’s service. Typing works without a mic.</p>
          </form>
          <div className="studio-starters"><p>{cards.length ? "Next thought" : "Start with a useful thought"}{mode === "demo" && <span>Demo examples</span>}</p><div>{starters.map((starter) => <button type="button" key={starter.kind} title={starter.text} onClick={() => { setFocusedId(null); void burn(starter.text); }}><strong>{starter.kind}</strong><span>{starter.hint}</span></button>)}</div></div>
        </section>
      </div>
      {notice && <div className="stage-notice" role="status">{notice}</div>}
      {stage && <button type="button" className="stage-exit studio-button" onClick={() => setStage(false)}>Exit clean stage <kbd>S</kbd></button>}
      {hands && camera === "live" && pinch.cursor && <div className={`stage-cursor${pinch.cursor.pinched ? " is-pinched" : ""}`} style={{ transform: `translate(${pinch.cursor.x}px, ${pinch.cursor.y}px)` }} aria-hidden />}
    </main>
  );
}
