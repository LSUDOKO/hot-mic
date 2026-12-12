/**
 * Isolated-world content script on meet.google.com.
 *
 * Draws the Hot Mic dock (a shadow-DOM panel only you see, with the live,
 * clickable OpenUI cards) and paints a snapshot of those cards onto
 * <canvas id="hotmic-overlay">, which main-world.ts composites into the
 * camera track Meet sends to everyone.
 */
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { toCanvas } from "html-to-image";
import { HudCard } from "@/components/HudCard";
import { useHotMic } from "@/hooks/useHotMic";
import hudCss from "@/app/hud.css";
import stageCss from "@/app/stage.css";
import dockCss from "./dock.css";

declare const __HOTMIC_API__: string;

const COL_W = 480; // overlay column, drawn at full frame height on the right
const COL_H = 720;

const overlay = document.createElement("canvas");
overlay.id = "hotmic-overlay";
overlay.width = COL_W;
overlay.height = COL_H;
overlay.dataset.empty = "1";
overlay.style.display = "none";
document.documentElement.append(overlay);

/** Paint the card column onto the overlay canvas, bottom-aligned. */
async function paint(node: HTMLElement | null, show: boolean) {
  const ctx = overlay.getContext("2d")!;
  if (!show || !node || !node.childElementCount) {
    ctx.clearRect(0, 0, COL_W, COL_H);
    overlay.dataset.empty = "1";
    return;
  }
  const snap = await toCanvas(node, {
    pixelRatio: 2,
    skipFonts: true,
    filter: (n) => !(n instanceof HTMLElement && n.classList.contains("stage-card__meta")),
  });
  const pad = 22;
  const scale = Math.min((COL_W - pad * 2) / snap.width, (COL_H - pad * 2) / snap.height);
  const dw = snap.width * scale;
  const dh = snap.height * scale;
  ctx.clearRect(0, 0, COL_W, COL_H);
  ctx.drawImage(snap, COL_W - pad - dw, COL_H - pad - dh, dw, dh);
  overlay.dataset.empty = "0";
}

function Dock() {
  const hm = useHotMic(__HOTMIC_API__);
  const [typed, setTyped] = useState("");
  const [onCamera, setOnCamera] = useState(true);
  const [open, setOpen] = useState(true);
  const cardsRef = useRef<HTMLDivElement | null>(null);

  // Re-snapshot whenever the cards change: streamed text, votes, sliders.
  // A trailing snapshot catches the end of the bar animations (600ms).
  useEffect(() => {
    const node = cardsRef.current;
    let t1: number | undefined;
    let t2: number | undefined;
    const schedule = () => {
      clearTimeout(t1);
      clearTimeout(t2);
      t1 = window.setTimeout(() => void paint(node, onCamera).catch(() => {}), 120);
      t2 = window.setTimeout(() => void paint(node, onCamera).catch(() => {}), 750);
    };
    schedule();
    const mo = node ? new MutationObserver(schedule) : null;
    mo?.observe(node!, { subtree: true, childList: true, characterData: true, attributes: true });
    node?.addEventListener("input", schedule);
    return () => {
      mo?.disconnect();
      node?.removeEventListener("input", schedule);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onCamera, hm.cards]);

  const listening = hm.speech.status === "listening";
  const status =
    hm.speech.status === "unsupported"
      ? "Speech needs Chrome"
      : hm.speech.status === "blocked"
        ? "Mic blocked"
        : hm.speech.status === "error"
          ? "Speech unavailable in this browser, type instead"
          : hm.gateNote || (listening ? "listening" : "press Mic, or type");

  return (
    <div className={`dock${open ? "" : " is-closed"}`}>
      <header className="dock__head">
        <button type="button" className="dock__brand" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="dock__dot" aria-hidden /> Hot Mic
        </button>
        <label className="dock__toggle" title="Show the cards in your camera for everyone on the call">
          <input type="checkbox" checked={onCamera} onChange={(e) => setOnCamera(e.target.checked)} /> On camera
        </label>
      </header>
      {open ? (
        <>
          {hm.notice ? (
            <div className="dock__notice" role="status">
              {hm.notice}
            </div>
          ) : null}
          <div className="dock__cards" ref={cardsRef} aria-label="Hot Mic cards" aria-live="polite">
            {hm.cards.map((card) => (
              <HudCard key={card.id} card={card} onAction={hm.onAction} onDismiss={hm.dismiss} />
            ))}
          </div>
          {hm.decisions.length ? (
            <aside className="stage-rail dock__rail" aria-label="Decisions">
              <div className="stage-rail__title">Decided</div>
              {hm.decisions.map((d) => (
                <div key={d.id} className="stage-rail__item" data-testid="decision">
                  {d.text}
                </div>
              ))}
            </aside>
          ) : null}
          {hm.speech.interim ? <div className="dock__caption">{hm.speech.interim}</div> : null}
          <form
            className="dock__bar"
            onSubmit={(e) => {
              e.preventDefault();
              void hm.burn(typed);
              setTyped("");
            }}
          >
            <button
              type="button"
              className={`dock__mic${listening ? " is-on" : ""}`}
              onClick={() => (listening ? hm.speech.stop() : hm.speech.start())}
              aria-pressed={listening}
            >
              {listening ? "● Live" : "Mic"}
            </button>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Say it, or type it…"
              aria-label="Say something"
            />
            <button type="submit" className="dock__burn" disabled={!typed.trim()}>
              Burn
            </button>
            {hm.cards.length ? (
              <button type="button" className="dock__clear" onClick={hm.clear} title="Clear cards">
                Clear
              </button>
            ) : null}
          </form>
          <div className="dock__status" data-testid="speech-status">
            {status}
          </div>
        </>
      ) : null}
    </div>
  );
}

const host = document.createElement("hot-mic-dock");
const shadow = host.attachShadow({ mode: "open" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(`${hudCss}\n${stageCss}\n${dockCss}`);
shadow.adoptedStyleSheets = [sheet];
const mount = document.createElement("div");
shadow.append(mount);
// Keep our typing away from Meet's keyboard shortcuts.
for (const type of ["keydown", "keyup", "keypress"]) host.addEventListener(type, (e) => e.stopPropagation());
document.documentElement.append(host);
createRoot(mount).render(<Dock />);
