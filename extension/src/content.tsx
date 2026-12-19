/** Isolated-world dock. Closed shadow DOM is best-effort encapsulation, not a
 * security boundary against Meet or other extensions. Only opted-in canvas
 * pixels are intentionally exposed; prompts, controls and form state stay here.
 */
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { toCanvas } from "html-to-image";
import { HudCard } from "@/components/HudCard";
import { useHotMic } from "@/hooks/useHotMic";
import hudCss from "@/app/hud.css";
import stageCss from "@/app/stage.css";
import dockCss from "./dock.css";
import { createOverlayPainter, type Placement, type OverlaySize } from "./overlay";

declare const __HOTMIC_API__: string;
const overlay = document.createElement("canvas");
overlay.id = "hotmic-overlay";
overlay.style.display = "none";
document.documentElement.append(overlay);
const STATUS_LABELS = {
  idle: "Camera wrapper waiting for a camera",
  ready: "Camera wrapper ready",
  muted: "Camera muted; shared cards suppressed",
  ended: "Camera stopped",
  unsupported: "Camera wrapper unsupported; original camera only",
  error: "Camera wrapper failed; shared cards unavailable",
};
type CameraStatus = keyof typeof STATUS_LABELS;

function Dock() {
  const hm = useHotMic(__HOTMIC_API__);
  const [typed, setTyped] = useState("");
  const [sharing, setSharing] = useState(false);
  const [open, setOpen] = useState(true);
  const [placement, setPlacement] = useState<Placement>("right");
  const [size, setSize] = useState<OverlaySize>("standard");
  const [camera, setCamera] = useState<CameraStatus>("idle");
  const [captureError, setCaptureError] = useState<string | null>(null);
  const cardsRef = useRef<HTMLDivElement | null>(null);
  const painter = useRef<ReturnType<typeof createOverlayPainter> | null>(null);

  useEffect(() => {
    const paint = createOverlayPainter(overlay, toCanvas, setCaptureError);
    painter.current = paint;
    const status = (event: Event) => {
      const value: unknown = (event as CustomEvent).detail;
      if (typeof value === "string" && Object.hasOwn(STATUS_LABELS, value)) setCamera(value as CameraStatus);
    };
    document.addEventListener("hotmic:camera-status", status);
    document.dispatchEvent(new Event("hotmic:camera-status-request"));
    return () => {
      paint.dispose();
      painter.current = null;
      document.removeEventListener("hotmic:camera-status", status);
    };
  }, []);

  useEffect(() => {
    const node = cardsRef.current;
    const paint = painter.current;
    paint?.setSource(node);
    const schedule = () => paint?.request();
    const observer = new MutationObserver(schedule);
    if (node) observer.observe(node, { subtree: true, childList: true, characterData: true, attributes: true });
    node?.addEventListener("input", schedule);
    node?.addEventListener("change", schedule);
    // CSS transitions do not produce DOM mutations; capture their settled state.
    const trailing = window.setTimeout(schedule, 750);
    node?.addEventListener("transitionend", schedule);
    node?.addEventListener("animationend", schedule);
    return () => {
      observer.disconnect();
      node?.removeEventListener("input", schedule);
      node?.removeEventListener("change", schedule);
      node?.removeEventListener("transitionend", schedule);
      node?.removeEventListener("animationend", schedule);
      clearTimeout(trailing);
    };
  }, [hm.cards]);

  const listening = ["listening", "starting"].includes(hm.speech.status);
  const speechStatus = hm.speech.status === "unsupported" ? "Speech needs Chrome"
    : hm.speech.status === "blocked" ? "Microphone blocked"
    : hm.speech.status === "error" ? "Speech unavailable; type instead"
    : hm.speech.status === "starting" ? "Starting speech recognition…"
    : hm.gateNote || (listening ? "Listening" : "Start microphone or type a card");

  return (
    <section className={`dock${open ? "" : " is-closed"}`} aria-label="Hot Mic controls">
      <header className="dock__head">
        <button type="button" className="dock__brand" aria-label={open ? "Collapse Hot Mic" : "Expand Hot Mic"}
          aria-expanded={open} aria-controls="hotmic-body" onClick={() => setOpen((value) => !value)}>
          <span className="dock__dot" aria-hidden="true" /> Hot Mic
        </button>
        <label className="dock__toggle" title="Opt in to adding card pixels to your camera track">
          <input type="checkbox" checked={sharing} onChange={(event) => {
            if (!event.nativeEvent.isTrusted) return;
            const value = event.target.checked;
            // Clear synchronously, before React updates or an old capture resolves.
            painter.current?.setSharing(value);
            setSharing(value);
          }} /> Share cards on camera
        </label>
      </header>
      <div className="dock__camera-status" role="status" aria-live="polite">
        <span>{sharing ? "Sharing requested" : "Sharing off"} · {STATUS_LABELS[camera]}</span>
        <span className="dock__delivery">Remote delivery is not verified.</span>
        <span className="dock__mode">{hm.mode === "unknown" ? "Backend not checked" : hm.mode === "demo" ? "Demo mode · rule-based OpenUI" : "Gateway mode · OpenUI inference"}</span>
      </div>
      {captureError ? <div className="dock__notice" role="alert">Card capture failed: {captureError}. Change a card to retry, or turn sharing off.</div> : null}
      <div id="hotmic-body" className="dock__body">
        <div className="dock__controls" hidden={!open}>
          <label>Frame placement
            <select aria-label="Frame placement" value={placement} onChange={(event) => {
              const value = event.target.value as Placement;
              painter.current?.setLayout(value, size); setPlacement(value);
            }}><option value="left">Left</option><option value="right">Right</option></select>
          </label>
          <label>Card size
            <select aria-label="Card size" value={size} onChange={(event) => {
              const value = event.target.value as OverlaySize;
              painter.current?.setLayout(placement, value); setSize(value);
            }}><option value="small">Small</option><option value="standard">Standard</option></select>
          </label>
        </div>
        {hm.notice ? <div className="dock__notice" role="status" hidden={!open}>{hm.notice}</div> : null}
        {/* Never unmount cards on collapse: renderer poll/form state survives.
            Fixed capture width and offscreen layout remain measurable when hidden. */}
        <div className="dock__cards" ref={cardsRef} aria-label="Hot Mic cards" aria-live="polite"
          aria-hidden={!open} inert={!open}>
          {hm.cards.map((card) => (
            <HudCard key={card.id} card={card} onAction={hm.onAction} onDismiss={(id) => {
              painter.current?.clear(); hm.dismiss(id);
            }} onState={hm.updateState} onCancel={hm.cancel} onRetry={hm.retry}
              onRefine={hm.refine} onUndo={hm.undo} onBookmark={hm.bookmark} />
          ))}
        </div>
        <div className="dock__local" hidden={!open}>
          {hm.decisions.length ? <aside className="stage-rail dock__rail" aria-label="Decisions">
            <div className="stage-rail__title">Decided</div>
            {hm.decisions.map((decision) => <div key={decision.id} className="stage-rail__item">{decision.text}</div>)}
          </aside> : null}
          {hm.speech.interim ? <div className="dock__caption">{hm.speech.interim}</div> : null}
          <form className="dock__bar" onSubmit={(event) => {
            event.preventDefault();
            if (!event.nativeEvent.isTrusted) return;
            void hm.burn(typed); setTyped("");
          }}>
            <button type="button" className={`dock__mic${listening ? " is-on" : ""}`}
              aria-label={listening ? "Stop microphone" : "Start microphone"} aria-pressed={listening}
              onClick={(event) => {
                if (event.nativeEvent.isTrusted) { if (listening) hm.speech.stop(); else hm.speech.start(); }
              }}>{listening ? "Mic live" : "Mic"}</button>
            <input value={typed} onChange={(event) => setTyped(event.target.value)}
              placeholder="Say it, or type it…" aria-label="Say something" maxLength={600} />
            <button type="submit" className="dock__burn" disabled={!typed.trim()}>Burn</button>
            <button type="button" className="dock__clear" disabled={!hm.cards.length} onClick={() => {
              painter.current?.clear(); hm.clear();
            }}>Clear cards</button>
          </form>
          <div className="dock__session" aria-label="Session exports">
            <span>{hm.sessionCards.length} recent cards · in memory</span>
            <button type="button" aria-label="Export session JSON" disabled={!hm.sessionCards.length && !hm.decisions.length}
              onClick={() => hm.exportSession("json")}>JSON</button>
            <button type="button" aria-label="Export session Markdown" disabled={!hm.sessionCards.length && !hm.decisions.length}
              onClick={() => hm.exportSession("markdown")}>Markdown</button>
          </div>
          <div className="dock__status" data-testid="speech-status">{speechStatus}</div>
          <p className="dock__status">Speech may process audio using your browser’s service. Typing works without a mic.</p>
        </div>
      </div>
    </section>
  );
}

const host = document.createElement("hot-mic-dock");
const shadow = host.attachShadow({ mode: "closed" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(`${hudCss}\n${stageCss}\n${dockCss}`);
shadow.adoptedStyleSheets = [sheet];
const mount = document.createElement("div");
shadow.append(mount);
// Reject scripted activation, including synthetic card actions. No pinch bridge:
// air-pinch remains a separate feature of the web app, not a trusted user event.
for (const type of ["click", "dblclick", "submit", "input", "change", "keydown", "keyup", "keypress", "pointerdown", "pointerup"]) {
  shadow.addEventListener(type, (event) => {
    if (!event.isTrusted) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, { capture: true });
}
for (const type of ["keydown", "keyup", "keypress"]) host.addEventListener(type, (event) => event.stopPropagation());
document.documentElement.append(host);
createRoot(mount).render(<Dock />);
